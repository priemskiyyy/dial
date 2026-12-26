# Releasing the packages

The three packages share one version. Each has a tag and a GitHub release of its own: `dial-v0.1.0`, `dial-effect-v0.1.0` and `dial-cli-v0.1.0`. Only a release on GitHub publishes. A push never does.

`.github/workflows/publish.yml` then runs every check, packs all packages, installs the tarballs and uses them, and publishes the one of the tag. It is the same file that was checked, and not built again. A prerelease gets the tag `next` on npm, and everything else `latest`.

**None of this has run on GitHub yet.** The [last section](#what-was-tried) says what was tried.

## Prepare a release

1. Set the version in the three `package.json` files, and the range for `@priemskiyyy/dial` in the other two, which begins with this version: `>=0.1.1 <0.2` for 0.1.1.
2. Write the entries in `CHANGELOG.md`, with the day of the release in place of `Unreleased`. `pnpm verify:release` reads the headings.
3. Only for the first release, take out what is true only before it:
   - [ ] "Nothing has been published yet" in `README.md`, `CHANGELOG.md`, `docs/index.md` and `docs/getting-started.md`
4. Run `pnpm check`, merge into `main`, and look at the checks on GitHub.
5. Create a GitHub release with the tag of the core, and approve the job that waits in the environment `npm`. Then do the same for the other two. The job refuses a package whose core is not there yet.

A version is never used twice. A mistake gets a new patch version.

## Before the first one

- Make the repository public. Provenance needs that, and the packages link to it.
- Turn on private vulnerability reporting in its settings, under Advanced Security. `SECURITY.md` sends people there.
- Create the environment `npm` in the settings of the repository, with yourself as its reviewer.
- Publish each package once by hand. npm can only trust a workflow for a package that exists.

`pnpm test:package` writes the tarballs and their checksums. The core goes first:

```sh
npm login
for package in dial dial-effect dial-cli; do
  (cd ".artifacts/release/@priemskiyyy/$package" \
    && shasum -a 256 -c SHA256SUMS \
    && npm publish ./*.tgz --access public --tag latest)
done
```

Then let npm trust the workflow and nobody's token. This needs npm 11.15 or newer:

```sh
for package in dial dial-effect dial-cli; do
  npm trust github "@priemskiyyy/$package" --file publish.yml --repository priemskiyyy/dial --environment npm --allow-publish
  npm access set mfa=publish "@priemskiyyy/$package"
done
```

Push the three tags afterwards, and create no GitHub release for this version, as that would publish it again. The next patch is the first one that goes through the workflow. Look for its provenance on the page of the package.

## What was tried

In December 2026, against a registry that ran only on one machine: the commands of the publishing job, without `--provenance`. The effect package was refused while the core was missing, and a version that was there already was refused too. An empty app then installed all three with the newest TypeScript, Effect and Zod, compiled, ran, and followed [Getting started](docs/getting-started.md) as it stands.

GitHub has run none of the workflows, and npm knows nothing of these packages. The environment, the approval, the trust between the two and the provenance were never tried.
