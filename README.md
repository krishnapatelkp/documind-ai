# DocuMind AI — Enterprise Document Intelligence & RAG Platform

**Your Documents. Organized. Searchable. Intelligent.**

[![Live Demo](https://shields.io)](https://vercel.app)
[![Backend API](https://shields.io)](https://onrender.com)
[![PostgreSQL](https://shields.io)](https://neon.tech)

**DocuMind AI** is a full-stack Retrieval-Augmented Generation (RAG) workspace built with **React.js, Node.js, Express.js, and PostgreSQL (`pgvector`)**. Upload invoices, contracts, business reports, or manufacturing SOPs, and query them in natural language with **verifiable, page-level source citations**.

---

## Key Features

* **Page-Aware PDF Ingestion Pipeline:** Extracts text page-by-page using `pdf-parse`, splits content into overlapping semantic chunks, and generates **768-dimension vector embeddings** (`gemini-embedding-001`).
* **Native Vector Search in PostgreSQL (`pgvector`):** Stores user accounts, document metadata, text chunks, and vector embeddings inside a single **Neon Serverless PostgreSQL** database using cosine similarity (`<=>`).
* **Grounded AI Q&A with Clickable Citations:** Uses **Gemini 3.5 Flash Lite** to answer questions strictly from retrieved excerpts, returning interactive `📄 Document • p.X` badges that scroll to and highlight the exact source page.
* **Cross-Document or Single-PDF Scope:** Switch seamlessly between querying your entire knowledge base or isolating a single active document.
* **3-Pane Dark-Mode SaaS Workspace:** Includes real-time indexing metrics (Indexed PDFs, Total Pages, Vector Chunks), category filtering, persistent chat history, and **JWT + `bcrypt`** authentication.

---

## System Architecture

```text
[ React + Vite Frontend (Vercel) ]
               │  HTTPS + JWT Bearer Token
               ▼
[ Node.js + Express REST API (Render / Docker) ]
       ├──► PDF Parsing & Overlapping Chunking (pdf-parse)
       ├──► Embeddings & Grounded Generation (@google/genai)
       └──► Relational + Vector Storage (Neon PostgreSQL + pgvector)
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React.js, Vite, JavaScript (ES6+), CSS3, Lucide Icons |
| **Backend** | Node.js, Express.js, Multer, `pdf-parse`, JWT, `bcryptjs` |
| **AI & Embeddings** | Google Gemini API (`gemini-embedding-001` 768-dim, `gemini-3.5-flash-lite`) |
| **Database** | PostgreSQL with `pgvector` extension (Neon Serverless) |
| **Deployment** | Vercel (Frontend), Render with Docker (Backend), GitHub |

---

## Database Schema (`pgvector`)

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE documents (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  page_count INTEGER DEFAULT 1,
  file_size_kb INTEGER DEFAULT 0,
  category VARCHAR(50) DEFAULT 'General',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE document_chunks (
  id SERIAL PRIMARY KEY,
  document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding vector(768)
);

CREATE TABLE chat_messages (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  role VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  citations JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP DEFAULT NOW()
);
```

---

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com
   cd documind-ai
   ```
2. **Configure & start Backend:**
   ```bash
   cd backend
   npm install
   # Create .env with PORT=5000, DATABASE_URL, JWT_SECRET, GEMINI_API_KEY
   npm run dev
   ```
3. **Configure & start Frontend:**
   ```bash
   cd ../frontend
   npm install
   # Create .env with VITE_API_URL=http://localhost:5000
   npm run dev
   ```

---

## Author

**Krishna Kumar Patel** — Full-Stack Web Developer  
* GitHub: [@krishnapatelkp](https://github.com/krishnapatelkp)
* LinkedIn: [Krishna Kumar Patel](https://www.linkedin.com/in/krishnakumarpatel/)
