# AGIES – Autonomous Multi-Agent Based Red Team Testing Service

<p align="center">
  <strong>AI-Powered Multi-Agent Web Application Security Testing Platform</strong>
</p>

AGIES is an AI-powered web application security testing platform that uses multiple specialized AI agents to automate different stages of security assessment. It helps identify potential vulnerabilities, analyze security risks, validate findings, and generate structured security reports.

The platform follows a multi-agent architecture in which each agent performs a specific security testing task and contributes to the overall assessment process.

## 🚀 Project Overview

Traditional web application security testing often requires significant manual effort, technical expertise, and time. AGIES aims to simplify this process through an autonomous multi-agent approach.

The system coordinates specialized agents to perform reconnaissance, vulnerability assessment, threat intelligence analysis, attack planning, validation, and report generation.

Its objective is to make web application security assessment more organized, efficient, and understandable.

## ✨ Key Features

- **Automated Reconnaissance:** Collects information about the target web application.
- **Vulnerability Assessment:** Identifies potential security weaknesses.
- **Threat Intelligence:** Analyzes relevant security information and potential threats.
- **Attack Planning:** Helps organize security testing based on identified findings.
- **Vulnerability Validation:** Evaluates findings to improve their accuracy.
- **AI-Powered Analysis:** Uses AI models to assist with security analysis.
- **Security Risk Assessment:** Helps prioritize vulnerabilities based on their severity.
- **Report Generation:** Generates structured security assessment reports.
- **Dashboard:** Provides an interface to manage and review security assessments.
- **PDF Reports:** Supports exporting assessment results into PDF format.

## 🤖 Multi-Agent Architecture

AGIES uses multiple specialized agents, each responsible for a particular stage of the security assessment.

| Agent | Responsibility |
|---|---|
| Reconnaissance Agent | Collects information about the target application. |
| Vulnerability Assessment Agent | Identifies potential security vulnerabilities. |
| Threat Intelligence Agent | Analyzes security threats and related intelligence. |
| Attack Planning Agent | Organizes testing strategies based on identified risks. |
| Validation Agent | Reviews and validates detected findings. |
| Report Generation Agent | Prepares structured security assessment reports. |

### How AGIES Works

1. The user provides an authorized target website.
2. The Reconnaissance Agent gathers relevant information.
3. The Vulnerability Assessment Agent analyzes potential weaknesses.
4. The Threat Intelligence Agent provides additional security context.
5. The Attack Planning Agent organizes the testing process.
6. The Validation Agent evaluates the identified findings.
7. The Report Generation Agent prepares the final assessment report.

## 💻 System Requirements

The following are suggested requirements for running and developing AGIES locally.

### Minimum Hardware Requirements

| Component | Minimum Requirement |
|---|---|
| Processor | Intel Core i3 / AMD equivalent |
| RAM | 8 GB |
| Storage | 5 GB free disk space |
| Internet | Stable internet connection |
| Display | 1366 × 768 resolution |

### Recommended Hardware Requirements

| Component | Recommended Requirement |
|---|---|
| Processor | Intel Core i5 / AMD Ryzen 5 or better |
| RAM | 16 GB or higher |
| Storage | 10 GB or more free disk space |
| Storage Type | SSD |
| Internet | High-speed internet connection |
| Display | Full HD (1920 × 1080) |

### Software Requirements

| Software | Requirement |
|---|---|
| Operating System | Windows 10/11, macOS or Linux |
| Runtime Environment | Node.js 20.9.0 or newer |
| Package Manager | npm |
| Frontend Framework | Next.js 16 |
| Programming Language | TypeScript |
| Code Editor | Visual Studio Code |
| Database | Neon PostgreSQL |
| Browser | Google Chrome, Firefox or Microsoft Edge |
| Version Control | Git and GitHub |

### Additional Requirements

- Active internet connection for AI API communication.
- Google AI API key and/or OpenAI API key, depending on configured agents.
- Neon PostgreSQL database connection.
- Better Auth configuration for authentication.
- Required environment variables configured before execution.

*Note: Hardware requirements are suggested development specifications. Actual resource consumption depends on the number of agents, scan workload, AI model usage and deployment environment.*

## 🛠️ Technology Stack

### Frontend
- Next.js
- React.js
- TypeScript
- Tailwind CSS
- Shadcn UI
- Lucide React

### Backend
- Next.js API Routes
- Node.js
- TypeScript

### Database & Authentication
- Neon PostgreSQL
- Drizzle ORM
- Better Auth

### Artificial Intelligence
- Vercel AI SDK
- Google AI SDK
- OpenAI SDK

### Additional Libraries
- PDF-lib
- Zod
- Dotenv

## 📂 Project Structure

```text
AGIES/
│
├── app/
│   ├── api/
│   │   ├── assessments/
│   │   ├── auth/
│   │   ├── copilot/
│   │   ├── scan/
│   │   └── ...
│   │
│   ├── dashboard/
│   ├── sign-in/
│   ├── sign-up/
│   ├── layout.tsx
│   └── page.tsx
│
├── components/
├── drizzle/
├── lib/
├── public/
├── drizzle.config.ts
├── next.config.mjs
├── package.json
└── tsconfig.json
```

*Note: This is a representative structure. Actual folders and API routes may vary.*

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Navigate to the Project

```bash
cd autonomous-red-team-service12
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env.local` file in the project root.

Add the environment variables required by your application:

```env
DATABASE_URL=

BETTER_AUTH_SECRET=
BETTER_AUTH_URL=

GOOGLE_GENERATIVE_AI_API_KEY=
OPENAI_API_KEY=
```

Configure the actual variable names according to your project source code. Never commit real credentials or API keys to GitHub.

### 5. Run the Development Server

```bash
npm run dev
```

Open your browser and visit:

```text
http://localhost:3000
```

### 6. Build for Production

```bash
npm run build
```

## 🔐 Security and Responsible Usage

AGIES is designed for authorized security testing and educational purposes.

- Only assess websites for which you have explicit permission.
- Follow responsible security testing practices.
- Protect API keys, database credentials, and authentication secrets.
- Validate security findings before treating them as confirmed vulnerabilities.
- Use controlled testing environments whenever possible.

Unauthorized security testing is not permitted.

## 🎯 Project Objectives

1. Automate different stages of web application security assessment.
2. Implement a multi-agent architecture for specialized security tasks.
3. Integrate AI models into vulnerability analysis.
4. Improve the organization and validation of security findings.
5. Generate understandable and structured security reports.
6. Reduce repetitive manual work in authorized security assessments.

## 🔮 Future Scope

- Integration with additional vulnerability intelligence sources.
- Improved false-positive detection.
- Advanced vulnerability prioritization.
- More specialized security agents.
- Background task processing for long-running assessments.
- Enhanced security reporting and analytics.
- Integration with additional security testing tools.

## 👨‍💻 Development Team

**Project Name:** AGIES

**Project Title:** Autonomous Multi-Agent Based Red Team Testing Service

**Department:** Computer Engineering – Cyber Security

**Institution:** G H Raisoni College of Engineering and Management, Nagpur

**Project Type:** Final Year Academic Project

---

<p align="center">
  <strong>AGIES – Making Web Application Security Testing Smarter Through AI and Multi-Agent Collaboration.</strong>
</p>
