# Agent Usage for Paseo

Open Agent Usage to compare token totals, estimates and budgets across local sessions. Start with local data. Add an SSH host only if you want remote collection.

## Data and permissions

The daemon reads supported local agent logs and databases. The scanner omits prompt-derived titles. Project names, session identifiers and usage totals remain. Archived totals for deleted logs expire after 90 days by default. An explicit zero means unlimited retention. Registry polling is disabled. Remote collection runs a collector over SSH and can save an incremental cache on the remote host. Prefer keys. Password configuration can persist credentials in hosts.json on the daemon host. Keep it private.

## Source and attribution

Otherhours maintains this independent adaptation of [CasonMo's paseo-agent-usage 0.9.1](https://github.com/CasonMo/paseo-agent-usage/tree/609903de7466d7d68c5f97a9e60d4a51769f5a25). The original MIT license and bundled notices are retained. [UPSTREAM.json](UPSTREAM.json) records the exact base. The differences described above apply to this edition. Promotional images, standalone artwork and screenshots are excluded.
