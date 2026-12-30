# CivicTech India: Fast-Pass Portal v2
Node 22.5+ + Express + built-in node:sqlite (no native build), JWT auth, multer uploads, vanilla JS front end (no build step).

    npm install
    npm run seed      # creates civictech.db with 15 desks, 3 adopted projects, 4 demo users
    npm start         # http://localhost:3000

Demo logins: citizen@demo.in / Citizen@123 · official@demo.in / Official@123 (DEPT-GRV-07) · admin@demo.in / Admin@123
Env: PORT, CTI_SECRET (JWT + hash signing key; change it outside local use).
