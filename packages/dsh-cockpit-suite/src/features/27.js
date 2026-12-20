    function themePresetHex(value) {
      const colors = themeColorsFor(value);
      return colors ? colors.light : null;
    }
