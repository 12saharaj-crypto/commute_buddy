# Deploying CommuteBuddy on Railway

The app serves its frontend and API from one Node.js service. Railway must also
have a MySQL service in the same project.

## 1. Prepare the source repository

Create a GitHub repository for this app and upload the application files:
`server.js`, `db.js`, `package.json`, `package-lock.json`, `public/`, and
`database/schema.sql`. Do not upload `.env`, `node_modules/`, or unrelated
files. The root `.gitignore` excludes these local files.

## 2. Create the Railway services

1. In Railway, create a project and add a MySQL service.
2. Add the Node.js app from the GitHub repository as another service in that
   same project.
3. In the app service's Variables settings, map the MySQL service's
   `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, and `MYSQLDATABASE`
   variables into the app service. Use Railway's variable-reference picker;
   do not copy credentials into source files.
4. Deploy the app service. Railway uses the `npm start` script and assigns the
   `PORT` environment variable automatically.

The app accepts both the Railway MySQL variable names and the `DB_*` names used
for local development.

## 3. Create the database tables

Open the MySQL service's query console, select its database, and run
`database/schema.sql`. This creates the tables required for registration,
login, and ride posts.

## 4. Open the public site

In the app service's Settings, generate a public domain. Open that HTTPS URL to
use the website from other devices.

Keep the MySQL service private to the Railway project, and never publish the
database password or commit `.env`.
