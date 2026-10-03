import { NextResponse } from "next/server"

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page not found · My Custom Ride</title>
    <meta name="robots" content="noindex" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <main>
      <p>404</p>
      <h1>That page is not here.</h1>
    </main>
  </body>
</html>
`

/** A missing share token has to answer before the app shell streams, or the status stays 200. */
export function shareMissResponse() {
  return new NextResponse(PAGE, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  })
}
