# Security audit: problems in the code

- **Date:** 2026-12-26
- **Covers:** the Laravel API (`apps/api`) and the web app deployed from the separate `akechi-crm-web` folder
- **Status:** nothing in this list is fixed yet
- **Keep this file private.** It describes open security holes.

**How each problem was checked**

- **Tested:** the problem was reproduced, or a tool or the live site confirmed it.
- **Code only:** found by reading the code, not reproduced.

## Summary

| # | Severity | Problem | Checked | Fixed |
| --- | --- | --- | --- | --- |
| 1 | High | An Admin can become Owner by resending an invitation | Tested | [ ] |
| 2 | High | PHP packages have 29 known security issues | Tested | [ ] |
| 3 | Medium | Password guessing isn't limited enough | Partly tested | [ ] |
| 4 | Medium | Private review ratings are visible to other staff | Tested | [ ] |
| 5 | Medium | The login page can redirect to another site | Code only | [ ] |
| 6 | Medium | No two-factor login or "forgot password" | Code only | [ ] |
| 7 | Medium | The API can't see visitors' real IP addresses | Code only | [ ] |
| 8 | Low | API keys reach more than their scope | Tested | [ ] |
| 9 | Low | Security headers are missing | Tested | [ ] |
| 10 | Low | One person can run payroll alone | Code only | [ ] |
| 11 | Low | Login timing may reveal which emails have accounts | Code only | [ ] |

## High

### 1. An Admin can become Owner by resending an invitation

**Where:** [InvitationController.php, line 77](../apps/api/app/Http/Controllers/Api/Admin/InvitationController.php#L77), `resend()`

**Problem:** Creating an invitation checks that you are allowed to grant its roles (line 52). Resending one doesn't, and the response contains a new accept link.

**Risk:** Someone with the `identity.user.read` and `identity.user.invite` permissions can resend a pending Owner invitation, open the new link, set a password and sign in as Owner. The same works for any role higher than their own. It needs a pending invitation for an email that has no account yet.

**Test result:** Creating an Owner invitation was refused (403). Resending an existing one worked (200), and the new login had full Owner permissions.

**Fix:** Add the same check to `resend()`, before the new token is created:

```php
$invitation = $this->pending($id);
app(AccessController::class)->assertCanGrantRoles($invitation->role_ids);
```

Consider the same check in `destroy()`, so an Admin can't cancel an Owner invitation. Add a test that expects 403.

**Until it is fixed:** don't leave Owner invitations pending.

### 2. PHP packages have 29 known security issues

**Where:** `apps/api/composer.lock`

**Problem:** `composer audit` reports 8 high, 16 medium and 5 low issues:

| Package | High | Medium | Low |
| --- | --- | --- | --- |
| `symfony/http-foundation` | 3 | 4 | 1 |
| `symfony/mime` | 3 | 1 | 1 |
| `symfony/http-kernel` | 1 | 6 | 1 |
| `guzzlehttp/guzzle` | 1 | 0 | 0 |
| `symfony/routing` | 0 | 2 | 1 |
| `symfony/mailer` | 0 | 1 | 1 |
| `symfony/error-handler` | 0 | 1 | 0 |
| `league/commonmark` | 0 | 1 | 0 |

**Risk:** Not checked issue by issue. Some may affect features this app doesn't use.

**Fix:** Run `composer update` in `apps/api`, run the tests, confirm `composer audit` is clean, then deploy the new `composer.lock` and `vendor`.

## Medium

### 3. Password guessing isn't limited enough

**Where:** [AppServiceProvider.php, line 44](../apps/api/app/Providers/AppServiceProvider.php#L44)

**Problem:** The limit is 5 tries a minute for each combination of email and IP address. That leaves two gaps:

- There is no overall limit per IP address, so one password can be tried against many accounts.
- Accented spellings such as `ádmin@…` each get their own limit. MySQL's `utf8mb4_unicode_ci` setting should treat them as the same account as `admin@…`.

**Test result:** The same email was blocked after 5 tries. 8 accented spellings and 30 different emails from one IP address were not blocked. Matching accented emails to the real account was not tested on MySQL.

**Fix:** Use three limits together: per email and IP address, per IP address, and per email. Convert the email to plain ASCII (`Str::ascii`) before using it in a limit. Fix problem 7 at the same time; otherwise a per-IP limit could block everyone who uses the web app.

### 4. Private review ratings are visible to other staff

**Where:**

- [EmployeeController.php, line 571](../apps/api/app/Http/Controllers/Api/Hr/EmployeeController.php#L571): rating in the employee profile
- [EmployeeController.php, line 303](../apps/api/app/Http/Controllers/Api/Hr/EmployeeController.php#L303): rating written to the timeline
- [PerformanceController.php, line 230](../apps/api/app/Http/Controllers/Api/Hr/PerformanceController.php#L230): rating written to the timeline when a review cycle closes
- [EmployeeController.php, line 42](../apps/api/app/Http/Controllers/Api/Hr/EmployeeController.php#L42): employees can be sorted by rating

**Problem:** `config/permissions.php` says performance reviews are private, but the rating is included in data that ordinary members can read.

**Test result:** A Viewer was refused the reviews page (403), but the employee profile returned `rating: 2` and the timeline showed "Rated 2.0 / 5".

**Fix:** Return the rating, and allow sorting by it, only for people with `employee.review` or `performance.manage`. Leave the score out of new timeline entries and hide it in existing ones. Decide whether employees should see their own rating.

### 5. The login page can redirect to another site

**Where:** `src/components/auth/login-form.tsx`, lines 37 and 65, in `akechi-crm-web`. The same code is in [apps/web](../apps/web/src/components/auth/login-form.tsx#L37).

**Problem:** After sign-in, the page goes to whatever address is in `?next=`, without checking it.

**Risk:** An attacker can send a link to the real login page that leads to a fake site after sign-in.

**Fix:** Accept only paths inside the app, and otherwise use the dashboard:

```ts
function safeNext(value: string | null): string {
  const fallback = '/portal/dashboard';
  if (!value) return fallback;
  try {
    const base = window.location.origin;
    const url = new URL(value, base);
    return url.origin === base ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
```

Call it when sign-in succeeds, because `window` doesn't exist while the page renders on the server.

### 6. No two-factor login or "forgot password"

**Where:** `login-form.tsx` in the web app and [AuthController.php](../apps/api/app/Http/Controllers/Api/AuthController.php)

**Problem:** The login form contains an authenticator code box, but the API has no two-factor support. There is also no way to reset a forgotten password.

**Risk:** A stolen password is enough to sign in, including as Owner.

**Fix:** Add authenticator app codes, for Owners and Admins first. Add password reset by email, which needs email sending set up.

### 7. The API can't see visitors' real IP addresses

**Where:** [bootstrap/app.php](../apps/api/bootstrap/app.php), which has no `trustProxies` setting

**Problem:** Web app requests reach the API through the web server, so the API sees that server's address instead of the visitor's.

**Risk:**

- Anyone can block a person's web login by entering 5 wrong passwords a minute for their email.
- All visitors share the limits for the contact form and for accepting invitations.
- IP addresses in the audit log are unreliable.

**Fix:** Have the web app pass on the visitor's address, and have Laravel trust it only from known servers. **Don't trust every proxy**, because visitors could then fake their address. Check which addresses Hostinger uses first.

## Low

### 8. API keys reach more than their scope

**Where:** [routes/api.php, line 65](../apps/api/routes/api.php#L65), the `authenticated` group

**Problem:** Scopes are checked only on routes that require a permission. Routes open to any signed-in user accept any API key.

**Test result:** A key limited to `crm.lead.read` was refused contacts (403), but could list users' names and emails, read notes and notifications, and create a note.

**Fix:** Refuse API keys on these routes unless a route is explicitly allowed for them.

### 9. Security headers are missing

**Where:** `next.config.mjs` in `akechi-crm-web`, and the API's responses

**Problem:** Neither live site sends `Strict-Transport-Security`, `X-Frame-Options` or `frame-ancestors`, `X-Content-Type-Options`, or `Referrer-Policy`. The API also reveals its PHP version in `X-Powered-By`.

**Risk:** The login page can be embedded in another site and used to trick people into clicking (clickjacking).

**Fix:** Add the headers in `next.config.mjs` and in a Laravel middleware. Turn off `expose_php` in Hostinger's PHP settings.

### 10. One person can run payroll alone

**Where:** [PayrollController.php, line 273](../apps/api/app/Http/Controllers/Api/Payroll/PayrollController.php#L273), `approve()` and `markPaid()`

**Problem:** Someone with both `payroll.manage` and `payroll.approve` can prepare, approve and mark paid a run that includes their own pay.

**Fix:** Require a different person to approve the run. A company with only one payroll person needs an agreed exception, such as Owner approval.

### 11. Login timing may reveal which emails have accounts

**Where:** [AuthController.php, line 34](../apps/api/app/Http/Controllers/Api/AuthController.php#L34)

**Problem:** The password check is skipped when the email doesn't exist, so that reply may come back faster.

**Fix:** Check the password against a fixed dummy hash when no user is found.

## Related problems that aren't security holes

- **Invitation links don't work.** The web app has no `/accept-invite` page, so the link gives a 404. Problem 1 still works by calling the API directly.
- **Cookie consent isn't saved.** `src/app/api/consent/route.ts` in `akechi-crm-web` sends it to `http://localhost:3004`, which doesn't exist on the server, and still reports success.
- **`apps/web` in this repository uses an old Next.js version** with known critical issues. Don't deploy it. Use `akechi-crm-web`, which had no known package issues when checked.

## Suggested order

1. Problem 1: a small change that closes the most serious hole
2. Problem 2: package updates
3. Problems 3 and 7 together: login limits and IP addresses
4. Problems 4, 5 and 9
5. Problems 8, 10 and 11
6. Problem 6: the largest piece of work

## Not covered

- The live site while signed in
- The Hostinger account and its database settings
- The companies, contacts and deals code, which was only searched for risky patterns
- Some of the payroll, recruitment, attendance, import and timesheet code, which was not read in full
- Older code that isn't deployed, such as `services/` and `packages/db`
