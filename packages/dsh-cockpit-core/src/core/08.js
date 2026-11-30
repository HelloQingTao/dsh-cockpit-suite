    async function refreshFromHost(face) {
      if (!face || typeof face.getState !== 'function') return;
      // 有尚未推上去的本地改动时先落盘、本次跳过，避免用旧 host 值覆盖本地新值
      if (pendingStatePatch.size > 0) {
        flushStatePatch();
        return;
      }
      let res;
      try {
        res = unwrapRemote(await face.getState());
      } catch {
        return;
      }
      const state = res && res.ok && res.state;
      if (!state) return;
      for (const k of Object.keys(state)) {
        const raw = state[k];
        if (raw === null || raw === undefined) continue;
        if (hostRawState.get(k) === raw) continue;
        hostRawState.set(k, raw);
        emitPref(k);
      }
    }

    function usePref(key, fallback) {
      // 布尔型走 readBoolPref 兜底，避免 localStorage 脏值
      const read = () => (typeof fallback === 'boolean' ? readBoolPref(key, fallback) : readPref(key, fallback));
      const [value, setValue] = useState(() => read());
      useEffect(() => {
        const notify = () => setValue(read());
        prefListeners.add(notify);
        notify();
        return () => {
          prefListeners.delete(notify);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [key]);
      return value;
    }
