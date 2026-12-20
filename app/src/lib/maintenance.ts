// "Back soon" pause (D-063): while MAINTENANCE_MODE=on, every page answers with a short
// notice and HTTP 503 + Retry-After, which tells Google the site is down for a while,
// not gone. Used while the database is unavailable. Switch off by removing the variable
// in Vercel and redeploying.

export function maintenanceOn(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "on";
}

/** Files that still load normally during the pause: assets, icons and the ad/robots files. */
export function passesThrough(pathname: string): boolean {
  return (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/icons/") ||
    /^\/(ads\.txt|robots\.txt|bx-mark(-reverse)?\.svg|icon\.svg|apple-icon\.png|favicon\.ico|manifest\.webmanifest|sw\.js)$/.test(pathname)
  );
}

export const MAINTENANCE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BX News will be back soon</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>
  html,body{margin:0;height:100%}
  body{display:flex;align-items:center;justify-content:center;background:#0e3b43;color:#f7f3ea;
    font-family:Georgia,"Times New Roman",serif;text-align:center;padding:24px;box-sizing:border-box}
  main{max-width:34rem}
  img{width:72px;height:72px}
  .rule{width:64px;height:3px;background:#d9a441;margin:24px auto}
  h1{font-size:2rem;line-height:1.2;margin:16px 0 0}
  p{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:1.05rem;line-height:1.6;color:#d8e2e0;margin:0}
  small{display:block;margin-top:28px;font-family:system-ui,sans-serif;color:#9fb5b2;letter-spacing:.12em;text-transform:uppercase;font-size:.75rem}
</style>
</head>
<body>
<main>
  <img src="/bx-mark-reverse.svg" alt="">
  <h1>BX News will be back soon</h1>
  <div class="rule"></div>
  <p>We are moving BEMERICK EXPRESS to a new home and have paused the site for a short time. Thank you for your patience. Please check back in a few days.</p>
  <small>BEMERICK EXPRESS · News. Insight. Impact.</small>
</main>
</body>
</html>`;
