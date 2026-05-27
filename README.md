# File Vault

A simple local file storage app for keeping PDFs, documents, images, and other files easy to find.

## Features

- Upload files from your laptop
- Add a title, tags, and notes
- Search by file name, title, tag, note, or file type
- Download stored files anytime
- Delete files when you no longer need them
- Stores files locally in `storage/`
- Stores searchable metadata locally in `data/files.json`

## Run Locally

```bash
npm start
```

Then open:

```text
http://localhost:3777
```

If port 3777 is already busy:

```powershell
$env:PORT="3000"; npm start
```

Then open:

```text
http://localhost:3000
```

## Important

This app stores files on the computer where it is running. GitHub Pages cannot host this backend because it only serves static websites. To access it from multiple devices, deploy it to a server that supports Node.js and persistent disk storage.
