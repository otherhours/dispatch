import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleMailText } from "../../server/bots/mail-content.ts";

test("mail previews preserve readable text without link destinations, images or scripts", () => {
  const html = '<p>See <a href="https://example.org">example &amp; notes</a>.' +
    '<img alt="image" src="https://example.org/image"></p><script>hidden</script>';
  assert.equal(visibleMailText(html), "See example & notes.");
  assert.equal(visibleMailText("<div>One<br>Two &lt; Three</div>"), "One\nTwo < Three");
});
