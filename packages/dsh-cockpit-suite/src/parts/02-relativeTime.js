    // ---------- 会话下拉右侧的相对时间（对齐宿主侧栏行内 timeLabel，不带「前」） ----------
    // 分档与宿主 primitives.relativeTime 一致：<1min→now / <1h→minutes / <1d→hours /
    // <30d→days / <365d→months / else→years，n 取 Math.floor。
    function relativeTime(updatedAt, now) {
      const s = Math.max(0, now - updatedAt);
      if (s < 6e4) return { unit: 'now', n: 0 };
      if (s < 36e5) return { unit: 'minutes', n: Math.floor(s / 6e4) };
      if (s < 864e5) return { unit: 'hours', n: Math.floor(s / 36e5) };
      if (s < 30 * 864e5) return { unit: 'days', n: Math.floor(s / 864e5) };
      if (s < 365 * 864e5) return { unit: 'months', n: Math.floor(s / (30 * 864e5)) };
      return { unit: 'years', n: Math.floor(s / (365 * 864e5)) };
    }
    function timeLabel(updatedAt, now) {
      if (!Number.isFinite(updatedAt) || updatedAt <= 0) return '';
      const { unit, n } = relativeTime(updatedAt, now);
      return unit === 'now' ? t('time.now') : t('time.' + unit).replace('{n}', String(n));
    }

