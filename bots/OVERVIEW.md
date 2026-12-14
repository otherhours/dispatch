# Bots for Paseo

Create a personal assistant in the sidebar. Configure its role and review permissions before enabling tools, scheduled tasks or integrations. The Apple Apps bridge is excluded from this edition.

## Data and permissions

**Automatic memory extraction starts off on a fresh installation.** Enabling it can send up to 2,000 characters each from a user message and reply, plus up to five memory summaries, to a background agent. The chat provider is required by default. Disabling that restriction permits another configured provider to receive this material. The optional migration helper resets extraction consent. Check both switches before sending a message. Manual memory, chat, mail, configured services and scheduled tasks operate separately. Runtime dependencies install from npm.

## Source and attribution

Otherhours maintains this independent adaptation of [zwmmm's paseo-bots-plugin 0.5.0](https://github.com/zwmmm/paseo-bots-plugin/tree/8c272ae07ba2d1fd5ae40334363116d6cbb8055c). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.

The React Native components retain their [separate license](../dispatch/client/bots/rnr/LICENSE).
