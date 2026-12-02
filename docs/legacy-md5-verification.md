# Legacy administrator password formula — verification status

Status: **CONFIRMED — `plain: md5(password)`**, verified on 2026-11-27 by running
`scripts/verify-legacy-md5.mjs` against an existing administrator credential,
which reported:

```
Match found: plain: md5(password)
```

Configured as **`ADMIN_LEGACY_MD5_LAYOUT=plain`** (`.env.example`, and the
deployment environment). The MD5 → bcrypt migration is enabled wherever that
variable is set; any environment that leaves it unset stays **disabled and
fail-closed** (`503 admin-migration-disabled`).

## How the formula was confirmed

`scripts/verify-legacy-md5.mjs` reads one administrator's `stud2022.killer`
(read-only), hashes the submitted password with a fixed list of candidate
formulas, and reports the label of the first digest that equals the stored value.

The **first** candidate matched — `plain: md5(password)` — which means:

* digest = `md5(<raw password bytes, UTF-8>)`, lowercase hexadecimal;
* **no trimming** (the separate `trimmed` candidate did not match),
* **no salt** (no `prefix`/`suffix`/fixed-salt candidate matched),
* **no extra material** such as e-mail, local-part or `reg_no` (those candidates
  did not match either),
* **single pass** (the `md5(md5(password))` candidate did not match).

The script compares against the stored value lowercased, so an uppercase stored
digest is tolerated; `verifyLegacyPassword()` decodes both digests to bytes and
compares them with `timingSafeEqual`, which is equivalent and case-insensitive.

Because `plain` is the first candidate, a reported match is unambiguous: no other
candidate could have had to be considered first.

## Evidence gathered before confirmation (kept for audit)

| Check | Result |
|---|---|
| Administrators | `stud2022` rows with `adminlevel='Yes'`: **5** (3 with `super='1'`, 2 with `super='0'`), all `status='Active'` |
| Stored password | `stud2022.killer`, `varchar(100)`, filled for all 5 administrators |
| Shape | **32 hexadecimal characters** for all 5; zero bcrypt (`$2%`), zero argon |
| `users` table | 15 rows, roles `student`/`user` only — **no administrator accounts, no admin role** |
| Code references to `killer` | none in `src/`; `git log -S killer` → no hits; no PHP in git history |
| SQL routines/triggers on `killer` | none (`grep` over the schema dump: 0 hits for `TRIGGER`/`PROCEDURE`/`FUNCTION`/`DELIMITER`/`md5`) |
| Local PHP source | none: `C:\xampp\htdocs` contains only the XAMPP default pages; no `*.php` under the project tree; XAMPP MySQL has no portal database |
| Project DB notes | `db/New folder/alphadeutsch_project_db.txt` documents columns only, "no credentials are stored in this file" |

Conclusion (as of the pre-confirmation audit): the portal that authenticates
administrators (`portal.alphadeutsch.com`) is **not present on this machine**, so
the formula had to be proven empirically rather than read from source.

## Re-verification (only if a specific administrator cannot sign in)

The formula is confirmed and does not need re-testing. If one particular
administrator's legacy login is ever rejected, re-run the verifier for **that**
account before touching any code:

```bash
node scripts/verify-legacy-md5.mjs
```

It asks for the administrator e-mail + password with a **masked prompt**, performs
a single `SELECT`, and prints only the candidate label that matched or `none`. It
never prints or stores the password, the hash or a digest, and it refuses
non-loopback hosts without `--allow-remote`. A `none` result for a working portal
password means that account's row uses something outside the supported layouts —
report it; do not guess.

## Configuration (current)

```env
ADMIN_LEGACY_MD5_LAYOUT=plain   # confirmed: md5(raw password, UTF-8)
ADMIN_LEGACY_MD5_SALT=          # unused by the plain layout
ADMIN_SESSION_TTL_HOURS=12
```

`plain` = `md5(password)`; `prefix` = `md5(salt + password)`; `suffix` = `md5(password + salt)`.
An environment without `ADMIN_LEGACY_MD5_LAYOUT` stays disabled by design.

## Safety properties that hold regardless of the formula

* `POST /api/admin/auth/signin` answers **503 `admin-migration-disabled`** whenever
  `ADMIN_LEGACY_MD5_LAYOUT` is absent, for an existing administrator that has no
  bcrypt hash. No session, no hash, no cookie.
* Non-administrator e-mails answer a generic `401 invalid-credentials`.
* `stud2022.killer`, `stud2022.reset_token`, `stud2022.adminlevel` and `super` are
  only ever **SELECTed**; no code path writes to `stud2022`.
* The legacy value is ignored as soon as a bcrypt hash exists in
  `admin_credentials`, so a failed bcrypt check never falls back to MD5.

## Guardrail for any future layout change

Do not extend the candidate list by guesswork. The two supported salted variants
cover the common cases; anything else (SHA-1 truncated to 32 chars, `crypt()`,
`password_hash` with a legacy pepper, etc.) needs an explicit, reviewed change to
`src/lib/auth/legacy-md5.ts` plus a new unit test for that exact formula.
