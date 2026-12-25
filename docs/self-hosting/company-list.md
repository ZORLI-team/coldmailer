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

## Add industries and company sizes

Overture does not know how many people work somewhere. [People Data Labs' free company list](https://docs.peopledatalabs.com/docs/free-company-dataset) does, for more than 22 million companies, and it names an industry for each. To add it:

1. Download it from [their page](http://www.peopledatalabs.com/company-dataset) as CSV, and unzip it. Their form asks you to accept their policies, so read them first; the command cannot do this for you.
2. Name the file when you make and upload the list:

   ```bash
   node scripts/company-directory.mjs --sizes <the CSV file> --bucket <your bucket>
   ```

The two are joined by website. Overture's name, place and kind of business win. People Data Labs adds the size, its industry as a second kind, and companies Overture does not have. **Find companies** then has a **Company size** filter.

A size is a range, such as 11-50, and is not known for every company. Without `--sizes` the next time, the sizes are gone from the list.

## Keep it fresh

Overture publishes a new release each month and keeps the last two. Run the command again when you want the new one; a few times a year is enough. People Data Labs updates its list each quarter. The old release's files stay in the bucket under `company-directory/<release>/`, and you can delete them once the new one is in use.

To remove the list, delete `company-directory/` from the bucket.

## What is in it

A company is in the list when Overture has a website and a kind of business for it, does not say it closed, and is at least half sure it exists. Left out:

- websites more than 25 places share, which are chains, directories and social pages;
- pages on a site builder's own address, such as `example.square.site`;
- phone numbers, email addresses and street addresses, which the command never reads.

From People Data Labs' list it reads only the name, website, industry, size and place, never a LinkedIn address.

A size or a kind of business can be wrong. Research reads each company's own site before anyone is written to.

The licences of the data are in [SOURCES.md](../SOURCES.md#company-list).
