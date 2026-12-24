import { useCallback, useEffect, useState } from "react";

export function useResource(loader, dependencies = []) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState({ loading: true });
  const reload = useCallback(() => setVersion(value => value + 1), []);
  useEffect(() => {
    let current = true;
    setResult({ loading: true });
    Promise.resolve().then(loader).then(
      data => { if (current) setResult({ data, loading: false }); },
      error => { if (current) setResult({ error: error.message, loading: false }); }
    );
    return () => { current = false; };
  // The caller supplies the values used by its loader.
  }, [...dependencies, version]);
  return { ...result, reload };
}
