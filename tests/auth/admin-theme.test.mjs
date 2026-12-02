import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  ADMIN_DARK_MEDIA_QUERY,
  ADMIN_THEME_BACKGROUND,
  ADMIN_THEME_OPTIONS,
  ADMIN_THEME_STORAGE_KEY,
  adminThemeInitScript,
  applyAdminTheme,
  parseAdminThemePreference,
  readAdminThemePreference,
  resolveAdminTheme,
  writeAdminThemePreference,
} = require("../build/admin/admin-theme.js");

function memoryStore(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

function fakeRoot() {
  const attributes = {};
  const classes = {};
  return {
    attributes,
    classes,
    classList: {
      toggle: (token, force) => {
        classes[token] = Boolean(force);
        return Boolean(force);
      },
    },
    setAttribute: (name, value) => {
      attributes[name] = value;
    },
  };
}

/** Runs the real pre-paint script against mocked browser globals. */
function runInitScript({ stored = null, prefersDark = false, storageThrows = false }) {
  const root = fakeRoot();
  const windowMock = {
    localStorage: {
      getItem: () => {
        if (storageThrows) throw new Error("blocked");
        return stored;
      },
    },
    matchMedia: (query) => ({ matches: query === ADMIN_DARK_MEDIA_QUERY && prefersDark }),
  };
  // eslint-disable-next-line no-new-func
  new Function("window", "document", adminThemeInitScript())(windowMock, { documentElement: root });
  return root;
}

describe("admin theme model", () => {
  it("has exactly the three documented preferences", () => {
    assert.deepEqual(
      ADMIN_THEME_OPTIONS.map((option) => option.value),
      ["system", "light", "dark"],
    );
  });

  it("defaults to system for unknown or missing values", () => {
    for (const value of [null, undefined, "", "DARK", "sepia", 42, {}]) {
      assert.equal(parseAdminThemePreference(value), "system");
    }
    assert.equal(parseAdminThemePreference("dark"), "dark");
    assert.equal(parseAdminThemePreference("light"), "light");
    assert.equal(parseAdminThemePreference("system"), "system");
  });

  it("resolves system against the device preference", () => {
    assert.equal(resolveAdminTheme("dark", false), "dark");
    assert.equal(resolveAdminTheme("light", true), "light");
    assert.equal(resolveAdminTheme("system", true), "dark");
    assert.equal(resolveAdminTheme("system", false), "light");
  });

  it("reads and writes the preference without touching auth storage", () => {
    const store = memoryStore();
    assert.equal(readAdminThemePreference(store), "system");
    assert.equal(writeAdminThemePreference(store, "light"), true);
    assert.equal(store.data[ADMIN_THEME_STORAGE_KEY], "light");
    assert.equal(readAdminThemePreference(store), "light");
    assert.notEqual(ADMIN_THEME_STORAGE_KEY, "adminToken");
    assert.notEqual(ADMIN_THEME_STORAGE_KEY, "adminLeftAt");
  });

  it("survives a blocked or missing storage", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    assert.equal(readAdminThemePreference(blocked), "system");
    assert.equal(writeAdminThemePreference(blocked, "dark"), false);
    assert.equal(readAdminThemePreference(null), "system");
    assert.equal(writeAdminThemePreference(undefined, "dark"), false);
  });

  it("applies the theme as a class plus data attributes", () => {
    const darkRoot = fakeRoot();
    assert.equal(applyAdminTheme(darkRoot, "dark", false), "dark");
    assert.equal(darkRoot.classes.dark, true);
    assert.equal(darkRoot.attributes["data-admin-theme"], "dark");
    assert.equal(darkRoot.attributes["data-admin-theme-preference"], "dark");

    const lightRoot = fakeRoot();
    assert.equal(applyAdminTheme(lightRoot, "light", true), "light");
    assert.equal(lightRoot.classes.dark, false, "light removes the dark class");
    assert.equal(lightRoot.attributes["data-admin-theme"], "light");

    const systemRoot = fakeRoot();
    assert.equal(applyAdminTheme(systemRoot, "system", true), "dark");
    assert.equal(systemRoot.attributes["data-admin-theme-preference"], "system");
  });

  it("paints the right theme before hydration (no flash)", () => {
    const dark = runInitScript({ stored: "dark", prefersDark: false });
    assert.equal(dark.classes.dark, true);
    assert.equal(dark.attributes["data-admin-theme"], "dark");
    assert.equal(dark.attributes["data-admin-theme-preference"], "dark");

    const explicitLight = runInitScript({ stored: "light", prefersDark: true });
    assert.equal(explicitLight.classes.dark, false, "an explicit choice beats the device");
    assert.equal(explicitLight.attributes["data-admin-theme"], "light");

    const systemDark = runInitScript({ stored: null, prefersDark: true });
    assert.equal(systemDark.classes.dark, true);
    assert.equal(systemDark.attributes["data-admin-theme-preference"], "system");

    const systemLight = runInitScript({ stored: null, prefersDark: false });
    assert.equal(systemLight.classes.dark, false);
    assert.equal(systemLight.attributes["data-admin-theme"], "light");

    const blocked = runInitScript({ storageThrows: true, prefersDark: false });
    assert.equal(blocked.classes.dark, false, "blocked storage must not break startup");
    assert.equal(blocked.attributes["data-admin-theme-preference"], "system");
  });

  it("keeps status-bar colours in step with the resolved theme", () => {
    assert.equal(ADMIN_THEME_BACKGROUND.dark, "#0a0e17");
    assert.equal(ADMIN_THEME_BACKGROUND.light, "#f6f7f9");
  });
});
