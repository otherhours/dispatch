# Office helper exclusions

The helper adds these deny rules to the provider configuration. Treat this as a list of patterns. Nonstandard filenames and other tools may still expose data. Keep private material out of working directories.

  `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.dev`, `.env.test`, `.env.staging`, `.env.stage`, `.env.production`, `.env.prod`, `.env.docker`, `.envrc`, `*.env`, `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `key.properties`, `*.kdbx`, `credentials.json`, `credentials.yml`, `credentials.yaml`, `credentials.xml`, `credentials.csv`, `credentials.ini`, `credentials.toml`, `credentials.properties`, `secrets.json`, `secrets.yml`, `secrets.yaml`, `secrets.env`, `secrets.toml`, `secrets.properties`, `*.secrets`, `config/credentials.yml.enc`, `config/credentials/*.yml.enc`, `*.tfvars`, `*.tfstate`, `*.tfstate.backup`, `.npmrc`, `.netrc`, `.pgpass`, `.git-credentials`, `kubeconfig`.
  The home folders (each as the folder and `<folder>/**`): `~/.ssh`, `~/.aws`, `~/.azure`, `~/.gnupg`, `~/.kube`, `~/.config/gcloud`, `~/.config/gh`, `~/.docker`, `~/.paseo`.
  The home files: `~/.claude.json`, `~/.pypirc`. That is 68 rules.
