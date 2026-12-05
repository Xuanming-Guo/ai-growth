import assert from "node:assert/strict";
import test from "node:test";
import { findOfficialBusinessEmail } from "../lib/monitor-business-contacts.ts";

const html = (body, init = {}) => new Response(body, { ...init, headers: { "content-type": "text/html", ...init.headers } });

async function withFetch(fetcher, run) {
  const original = globalThis.fetch;
  globalThis.fetch = fetcher;
  try { await run(); } finally { globalThis.fetch = original; }
}

test("extracts a published mailto from the official homepage", async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, "https://shop.co.uk/");
    assert.equal(options.redirect, "manual");
    return html('<a href="mailto:Hello@Shop.co.uk">Email us</a>');
  }, async () => assert.deepEqual(await findOfficialBusinessEmail("https://shop.co.uk/"), { email: "hello@shop.co.uk", sourceUrl: "https://shop.co.uk/" }));
});

test("follows one same-host contact page and reads a visible email", async () => {
  const visited = [];
  await withFetch(async (url) => {
    visited.push(url);
    return url.endsWith("/contact") ? html("<main>Write to hello@shop.co.uk</main>") : html('<a href="/contact">Contact us</a>');
  }, async () => assert.deepEqual(await findOfficialBusinessEmail("https://shop.co.uk/"), { email: "hello@shop.co.uk", sourceUrl: "https://shop.co.uk/contact" }));
  assert.deepEqual(visited, ["https://shop.co.uk/", "https://shop.co.uk/contact"]);
});

test("rejects cross-host contact links and redirects", async () => {
  await withFetch(async () => html('<a href="https://other.co.uk/contact">Contact</a>'), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
  await withFetch(async () => new Response(null, { status: 302, headers: { location: "https://other.co.uk/contact" } }), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
});

test("follows one www to apex redirect, then only an official contact page", async () => {
  const visited = [];
  await withFetch(async (url) => {
    visited.push(url);
    if (url === "https://www.shop.co.uk/") return new Response(null, { status: 301, headers: { location: "https://shop.co.uk/" } });
    if (url === "https://shop.co.uk/") return html('<body><a href="/contact">Contact</a></body>');
    return html('<body>Email us at hello@shop.co.uk</body>');
  }, async () => assert.deepEqual(await findOfficialBusinessEmail("https://www.shop.co.uk/"), { email: "hello@shop.co.uk", sourceUrl: "https://shop.co.uk/contact" }));
  assert.deepEqual(visited, ["https://www.shop.co.uk/", "https://shop.co.uk/", "https://shop.co.uk/contact"]);
});

test("rejects sibling-subdomain redirects", async () => {
  await withFetch(async () => new Response(null, { status: 301, headers: { location: "https://mail.shop.co.uk/" } }), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
});

test("rejects private or invalid destinations before fetching", async () => {
  await withFetch(async () => { throw new Error("fetch must not run"); }, async () => {
    for (const url of ["http://shop.co.uk", "https://127.0.0.1/", "https://[::1]/", "https://localhost/", "https://api.local/", "https://shop.co.uk:8443/", "https://u:p@shop.co.uk/"]) {
      assert.equal(await findOfficialBusinessEmail(url), null, url);
    }
  });
});

test("rejects injected mailto and ignores addresses in scripts", async () => {
  await withFetch(async () => html('<script>const email="hidden@shop.co.uk"</script><a href="mailto:hello@shop.co.uk?bcc=other@elsewhere.co.uk">Bad link</a>'), async () => {
    // A mailto query is allowed as URL metadata; the address itself is still published.
    assert.deepEqual(await findOfficialBusinessEmail("https://shop.co.uk/"), { email: "hello@shop.co.uk", sourceUrl: "https://shop.co.uk/" });
  });
  await withFetch(async () => html('<script>const email="hidden@shop.co.uk"</script><a href="mailto:hello@shop.co.uk%0D%0Abcc:other@elsewhere.co.uk">Bad link</a>'), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
  await withFetch(async () => html('<script>const fake="<a href=\\"mailto:hidden@shop.co.uk\\">"</script>'), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
});

test("rejects an oversized HTML response", async () => {
  await withFetch(async () => html("<main>" + "x".repeat(1_048_577) + "hello@shop.co.uk</main>"), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
  await withFetch(async () => html("hello@shop.co.uk", { headers: { "content-length": "1048577" } }), async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/"), null);
  });
});

test("reads a published contact after a large inline CMS theme within the bounded limit", async () => {
  // Real official business pages exceed 450 KB before the visible footer.
  const theme = '<style>' + ' '.repeat(620_000) + '</style>';
  await withFetch(async () => html('<html><head>' + theme + '</head><body><footer><a href="mailto:hello@shop.co.uk">Contact us</a></footer></body></html>'), async () => {
    assert.deepEqual(await findOfficialBusinessEmail("https://shop.co.uk/"), { email: "hello@shop.co.uk", sourceUrl: "https://shop.co.uk/" });
  });
});

test("does not fetch after the shared contact deadline expires", async () => {
  let calls = 0;
  await withFetch(async () => { calls++; return html("hello@shop.co.uk"); }, async () => {
    assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/", { deadlineMs: Date.now() - 1 }), null);
  });
  assert.equal(calls, 0);
});

test("a contact redirect cannot restart the shared deadline", async () => {
  const originalNow = Date.now;
  let now = originalNow();
  let calls = 0;
  Date.now = () => now;
  try {
    await withFetch(async () => {
      calls++;
      now += 100;
      return new Response(null, { status: 301, headers: { location: "https://www.shop.co.uk/" } });
    }, async () => assert.equal(await findOfficialBusinessEmail("https://shop.co.uk/", { deadlineMs: now + 50 }), null));
  } finally { Date.now = originalNow; }
  assert.equal(calls, 1);
});
