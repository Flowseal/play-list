import io
import json
import re
import struct
import zipfile
import zlib

import httpx

CDNS = {
    "modrinth": {"cdn.modrinth.com"},
    "curseforge": {"edge.forgecdn.net", "mediafilez.forgecdn.net", "media.forgecdn.net"},
}
MAX_DIRECTORY = 2 * 1024 * 1024
MAX_MANIFEST = 2 * 1024 * 1024


def _validate(url: httpx.URL, provider: str):
    if url.scheme != "https" or url.host not in CDNS[provider] or url.userinfo or url.port not in (443, None):
        raise ValueError("Unexpected pack CDN")


async def manifest(client: httpx.AsyncClient, provider: str, link: str, size: int, count_mods=False):
    """Return parsed manifest, extra JAR count and optional CF mod list count."""
    url = httpx.URL(link)
    _validate(url, provider)
    if size < 64:
        raise ValueError("Missing archive size")
    
    if url.host == "edge.forgecdn.net":
        async with client.stream("GET", url, follow_redirects=False) as response:
            if not response.is_redirect:
                raise ValueError("Missing CDN redirect")
            url = url.join(response.headers["location"])
            _validate(url, provider)

    async def read(start: int, end: int) -> bytes:
        if not (0 <= start < end <= size and end - start < size and end - start <= MAX_DIRECTORY):
            raise ValueError("Invalid byte range")
        headers = {"Range": f"bytes={start}-{end - 1}", "Accept-Encoding": "identity"}
        async with client.stream("GET", url, headers=headers, follow_redirects=False) as response:
            if (
                response.status_code != 206
                or response.headers.get("Content-Range") != f"bytes {start}-{end - 1}/{size}"
                or response.headers.get("Content-Encoding", "identity") != "identity"
            ):
                raise ValueError("Ranges unavailable")
            data = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=32768):
                if len(data) + len(chunk) > end - start:
                    raise ValueError("Range too large")
                data.extend(chunk)
            if len(data) != end - start:
                raise ValueError("Truncated range")
            return bytes(data)

    start = max(size // 2, size - 65557)
    data = await read(start, size)
    pos = data.rfind(b"PK\x05\x06")
    if pos < 0 or pos + 22 > len(data):
        raise ValueError("Invalid ZIP footer")
    entries, length, offset = struct.unpack_from("<HII", data, pos + 10)
    if length > MAX_DIRECTORY or entries > 16000 or offset + length != start + pos:
        raise ValueError("Unsupported ZIP directory")
    if offset < start:
        data = await read(offset, start) + data
        start = offset

    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = archive.infolist()
            if len(members) != entries:
                raise ValueError("Invalid directory size")
            files = {f.filename: f for f in members}
            if len(files) != entries:
                raise ValueError("Duplicate ZIP entries")
    except (zipfile.BadZipFile, NotImplementedError, struct.error) as error:
        raise ValueError("Cannot read ZIP directory") from error

    async def entry(name: str) -> bytes:
        info = files[name]
        if info.file_size > MAX_MANIFEST or info.compress_size > 512 * 1024 or info.flag_bits & 1:
            raise ValueError("Unsupported ZIP entry")
        begin = start + info.header_offset
        end = min(offset, begin + 30 + len(name) + 512 + info.compress_size)
        if begin >= start:
            block = data[begin - start : end - start]
        else:
            block = await read(begin, end)
        if len(block) < 30 or not block.startswith(b"PK\x03\x04"):
            raise ValueError("Invalid ZIP entry")
        header = 30 + sum(struct.unpack_from("<HH", block, 26))
        raw = block[header : header + info.compress_size]
        if info.compress_type == zipfile.ZIP_DEFLATED:
            try:
                raw = zlib.decompressobj(-15).decompress(raw, MAX_MANIFEST + 1)
            except zlib.error as error:
                raise ValueError("Invalid compression") from error
        elif info.compress_type != zipfile.ZIP_STORED:
            raise ValueError("Unsupported compression")
        if len(raw) != info.file_size or zlib.crc32(raw) != info.CRC:
            raise ValueError("Invalid entry contents")
        return raw

    extra = sum(bool(re.fullmatch(r"(?:(?:client-|server-)?overrides/)?mods/.*\.jar", f, re.I)) for f in files)
    path = "manifest.json" if provider == "curseforge" else "modrinth.index.json"
    payload = json.loads(await entry(path))
    if (
        not isinstance(payload, dict)
        or not isinstance(payload.get("files"), list)
        or not all(isinstance(item, dict) for item in payload["files"])
    ):
        raise ValueError("Invalid pack manifest")
    count = None
    if count_mods and "modlist.html" in files:
        listing = await entry("modlist.html")
        classes = re.findall(rb"curseforge\.com/minecraft/([\w-]+)/", listing, re.I)
        if len(classes) == len(payload["files"]):
            count = classes.count(b"mc-mods") + extra
    return payload["files"], extra, count
