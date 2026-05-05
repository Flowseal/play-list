import { reaction } from "mobx";
import { useEffect, useState } from "react";

export const useStoreValue = <T>(selector: () => T): T => {
  const [value, setValue] = useState<T>(() => selector());

  useEffect(() => {
    const dispose = reaction(
      selector,
      (nextValue) => {
        setValue(nextValue);
      },
      { fireImmediately: true },
    );

    return () => {
      dispose();
    };
  }, [selector]);

  return value;
};
