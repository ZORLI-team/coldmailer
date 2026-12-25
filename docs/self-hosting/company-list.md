# Load the company list

**Find companies** searches a list that lives in your own Cloudflare account. It is a copy of [Overture Maps](https://overturemaps.org) Places, open data on businesses around the world. Until you load it, the screen says so, and everything else works as before.

The list costs nothing to use: no key, no account, and Zorli calls nobody when someone searches. The whole world should take under 1 GB of R2.

## What you need

- This repository, with `pnpm install` done.
- The `duckdb` command line program: [duckdb.org/install](https://duckdb.org/install).
- To upload: your bucket's name (`BLOBS` in `apps/api/wrangler.self-host.jsonc`), and `CLOUDFLARE_API_TOKEN` in your shell with **Workers R2 Storage: Edit**.
- Free disk space: about 2 GB for one file at a time, and a few GB for what is kept. The whole world is about 13 GB of downloads.

## Load it

1. Make the list and look at it. This uploads nothing:

   ```bash
   node scripts/company-directory.mjs
   ```

   Add `--countries US,GB` for only the countries you sell to. That makes a smaller list, but downloads as much.

2. Upload it:

   ```bash
   node scripts/company-directory.mjs --bucket <your bucket>
   ```

   What step 1 downloaded is used again.

3. Open **Companies**, then **Find companies**. It works at once; nothing needs a deploy.

If it stops, run it again. The list in use changes only when the last file is up, so people keep searching the old one until then.

## Keep it fresh

Overture publishes a new release each month and keeps the last two. Run the command again when you want the new one; a few times a year is enough. The old release's files stay in the bucket under `company-directory/<release>/`, and you can delete them once the new one is in use.

To remove the list, delete `company-directory/` from the bucket.

## What is in it

A company is in the list when Overture has a website and a kind of business for it, does not say it closed, and is at least half sure it exists. Left out:

- websites more than 25 places share, which are chains, directories and social pages;
- pages on a site builder's own address, such as `example.square.site`;
- phone numbers, email addresses and street addresses, which the command never reads.

It does not know how many people work somewhere, and a kind of business can be wrong. Research reads each company's own site before anyone is written to.

The licences of the data are in [SOURCES.md](../SOURCES.md#company-list).
