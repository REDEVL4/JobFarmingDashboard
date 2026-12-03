# Resume writing rules

Agreed 2026-12-03. These rules apply to every resume the job bot or outreach bot writes. They do not replace the older impact-first instructions. Both apply. The 7-Hexagon / 10-TCS bullet count is not a rule and must not be enforced.

Do not send a resume or a message until the owner reviews it.

## Summary

Locked 2026-12-03, 1:27 PM CT. Use these rules for every new summary.

### Structure

- Two sentences. No third sentence.
- Sentence 1: Professional identity + relevant experience + strongest technical capabilities + systems or solutions built.
- Sentence 2: Strongest measurable engineering achievements + scale + resulting performance, reliability, or business improvement.

### Must communicate

- Who I am: target professional identity aligned with the job description.
- Experience: relevant years of professional software engineering experience. Use 3 years.
- Technical strengths: the most relevant languages, frameworks, platforms, and engineering capabilities for the target role.
- Measurable impact: the strongest verified achievements, such as reduced latency, improved reliability, faster issue resolution, increased throughput, reduced cost, or improved processing efficiency.
- Scale and business value: the size, complexity, transaction volume, or production environment in which those improvements were delivered.

### Writing rules

- Lead with a clear professional identity and relevant years of experience.
- Prioritize measurable engineering outcomes over generic responsibility statements.
- Connect the technical work directly to the improvement it produced. Say what was optimized, automated, developed, or resolved, and the resulting impact.
- Select the strongest two or three achievements that best match the target position. Quantified results over a long list of technologies.
- Include relevant technical keywords naturally. Do not turn the summary into a skills inventory.
- Demonstrate both engineering capability and business or operational value.
- Use concrete metrics wherever verified evidence exists: percentages, latency, MTTR, transaction volume, throughput, SLA, cost savings.
- Do not repeat achievements that are already prominent in the bullets.
- Keep the language direct, distinctive, professional, and natural. No generic AI phrases, filler, exaggerated claims, or unsupported metrics.
- Never invent or imply professional experience with a technology that is only supported by academic or personal projects. Exception: FastAPI stays in the locked Python summary stack, because the owner overrode that on 2026-12-03.
- No fluff. No generic claims. No keyword stuffing. No unsupported accomplishments.
- Tailor every summary to the target job description.
- Must hook a recruiter in under 10 seconds.
- Do not write "I would bring," "eager," "hands-on with," or "nearly 3 years."
- Do not claim a research model was deployed in production.

### Employer facts, keep distinct

- The 45% SQL cut is TCS. Do not attach it to Hexagon.
- The 10M+ volume and the 2-hour to 45-minute recovery are Hexagon.
- Say diagnostic tooling. Do not write a Python monitoring or anomaly-detection system.
- Do not name .NET in a Python summary.

### Sentence one lead

- ML: Python, PyTorch, scikit-learn, computer vision, model development.
- .NET: C#, .NET, APIs, backend engineering.
- Data engineering: Python, SQL, Spark, cloud pipelines. Hadoop, HDFS, and Hive only if that job asks and a bullet shows the work.
- Applied AI: LLMs, inference, RAG, and the engineering around them.
- Research-heavy ML or AI: the paper, the method, and the measured result first. Research is not its own resume type.
- Python: Python, FastAPI, and SQL.

### Sentence two proof

- ML: the ResNet result, then production engineering so the model runs outside a notebook.
- .NET: a production number such as the 10M+ transactions or the MTTR drop, then APIs and reliable backend systems.
- Data engineering: a pipeline or SQL result, then pipelines that move and reconcile large data.
- Applied AI: an inference result, such as the gateway latency drop, then serving, not a prompt demo.
- Research-heavy: the 10% to 71% result is in sentence one. Sentence two is the method plus the production engineering he adds.
- Python: the 45% SQL cut at TCS, then the Hexagon 10M+ volume and the 2-hour to 45-minute recovery, then the value clause.

### Locked ML summary

Use this exact text for ML resumes:

Machine learning engineer with 3 years building data-intensive applications and computer vision models in Python, PyTorch, scikit-learn, and CNN architectures. Co-authored ACM ICICT 2026 research where adversarial training raised attacked ResNet-50 accuracy from about 10% to 71% on medical X-ray classification, and brings production engineering, APIs, SQL, and Azure pipelines, to models that have to run outside a notebook.

### Locked Python summary

Use this exact text for Python resumes. Locked 2026-12-03, 1:17 PM CT:

Python Developer with 3 years of software engineering experience building backend services and REST API integrations in Python, FastAPI, and SQL. Reduced SQL query latency by 45% through indexing and execution-plan tuning at TCS, and supported Hexagon integrations processing 10M+ monthly transactions, where diagnostic tooling cut mean time to recovery from 2 hours to 45 minutes, bringing reliable, scalable backend systems and data workflows.

## Experience bullets

- 4 or 5 bullets per role. Use 4 when the job is narrow.
- Pick the bullets that match the job. Do not pad to a fixed count.
- Each bullet is short, impact-first, and metric-driven, under about 20 words.
- Real numbers only. No filler.
- Do not raise title, seniority, or scope.
- No fluff, no generic responsibilities, no "independent," and no junior wording such as "beyond assigned responsibility."

Held out until a job needs them: the loyalty pipeline, the Breeze flight-schedule API, the IndiGo TTY adapter, the runbooks, and the ION BOD mapping. A .NET posting uses those instead of the ML-leaning set.

## Research

Keep "Co-authored" for the ACM ICICT 2026 paper. He is the second author.

Use this exact code bullet. Do not write "Co-implemented":

Implemented PyTorch training and attack/defense code for ResNet-50, DenseNet-121, GoogLeNet, and EfficientNet-B0.

## Projects, skills, and keywords

- A project needs a stack, a scale, and one measured outcome, and only if it fits the job.
- Keywords he supplied stay in when the work supports them. Do not drop them, and do not stuff them into the summary.
- Hadoop, HDFS, and Hive stay in skills or in a bullet. They do not open a summary unless the posting is a Hadoop job and a bullet shows the work.
