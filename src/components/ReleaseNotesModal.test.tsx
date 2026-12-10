import assert from "node:assert/strict";
import { it } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import { RELEASES } from "../data/releaseNotes";

it("highlights account creation and practice sync only in the release popup", () => {
  const release = RELEASES.find((item) => item.version === "2.0.0");
  assert.ok(release);

  const markup = renderToStaticMarkup(
    <ReleaseNotesModal
      release={release}
      onClose={() => {}}
      onOpenReleaseNotes={() => {}}
    />,
  );

  assert.match(markup, /Create an account with Google or email/);
  assert.match(markup, /Keep your practice in sync/);
  assert.match(markup, /viewBox="0 0 760 200"/);
  assert.doesNotMatch(markup, /More in this update/);
  assert.doesNotMatch(markup, /Preview, pause, and recover synced data/);
  assert.doesNotMatch(markup, /A louder click and an optional first-beat accent/);
  assert.doesNotMatch(markup, /Custom SoundFont file handling/);
  assert.match(markup, /All patch notes/);
});
