/*
 * u/PranjalSapkota: all posts and comments live here.
 *
 * Post fields
 *   id         slug used in post.html?id=<slug>
 *   flair      Project | Research | Experience | Certification | Meta
 *   pinned     true = mod-pinned, always first in the feed
 *   hotRank    hand-picked order for the "Hot" tab (1 = top)
 *   date       ISO date, used ONLY to sort the "New" tab
 *   dateLabel  what is shown next to the post (omitted when the source has no date)
 *   votes      made-up seed score; the visitor's own vote (localStorage) is added on top
 *   image / imageAlt              a single image (card + post page)
 *   gallery    [{src, alt, caption?, link?}]  swipeable multi-image post; link is a URL or {url, label}
 *   links      [{label, url}]
 *   tags       chips and search keywords
 *   body       trusted HTML
 *   comments   tree of {a: author, op: true for OP, v: seed score, b: html, r: replies[]}
 *
 * NOTE: dates for the certification posts are not in the source material.
 * Their `date` values are placeholders that only affect the order of the New tab.
 */
window.FLAIRS = ["Project", "Research", "Experience", "Certification", "Meta"];

window.POSTS = [
  /* ------------------------------------------------------------------ */
  {
    id: "welcome",
    flair: "Meta",
    pinned: true,
    hotRank: 0,
    date: "2026-12-17",
    dateLabel: "Dec 2026",
    votes: 2417,
    title: "Welcome to u/PranjalSapkota: who I am and what's here",
    tags: ["About", "Agentic AI", "Machine Learning", "Full-stack"],
    links: [
      { label: "GitHub", url: "https://github.com/8ven0m8" },
      { label: "LinkedIn", url: "https://www.linkedin.com/in/pranjal-sapkota-6370822a6/" },
      { label: "Resume (PDF)", url: "resume.pdf" }
    ],
    body: `
<p>Hi, I'm Pranjal. I'm a computer science engineering student at VIT Vellore (B.Tech, 2023 to 2027), based in Kathmandu, Nepal. I build agentic AI systems and full-stack products.</p>
<p><strong>Currently:</strong> Intern at Channakya Software.</p>
<h3>What's in this sub</h3>
<p>This subreddit is my portfolio. Every piece of work is a post, and the flair tells you what kind:</p>
<ul>
  <li><strong>Research</strong>: <a href="post.html?id=faultbench">FaultBench-Industrial</a> and <a href="post.html?id=pathogen-cnn-vs-vit">CNNs vs Vision Transformers on pathogen plates</a></li>
  <li><strong>Project</strong>: <a href="post.html?id=fluxapply">FluxApply</a>, the <a href="post.html?id=mcp-react-chatbot">MCP ReAct chatbot</a>, <a href="post.html?id=smallllm">SmallLLM</a> and <a href="post.html?id=credit-card-fraud">Credit Card Fraud Detection</a></li>
  <li><strong>Experience</strong>: <a href="post.html?id=vit-btech">B.Tech at VIT</a> and <a href="post.html?id=independent-research">independent research</a></li>
  <li><strong>Certification</strong>: the <a href="post.html?id=quantum-ai-workshop">Quantum AI workshop</a>, <a href="post.html?id=code-in-place">Code in Place</a>, <a href="post.html?id=innovation-x">INNOVATION-X</a> and the <a href="post.html?id=kaggle-certs">Kaggle certs megathread</a></li>
</ul>
<h3>What I like working on</h3>
<p>The whole pipeline, from a LangGraph node diagram on paper to a webhook firing in production. Outside coursework I've built LLM orchestration tools, deep learning systems, computer vision systems and reinforcement-learning simulations.</p>
<h3>Housekeeping</h3>
<p>Sort with Hot, New or Top, filter with the flair chips, or use the search box. The community rules are in the sidebar. For collaborations or questions, use <strong>Message the mods</strong>.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 312,
        b: "Quick map if you only have two minutes: <a href=\"post.html?id=fluxapply\">FluxApply</a> is the production SaaS, <a href=\"post.html?id=faultbench\">FaultBench</a> is the research paper, and the <a href=\"post.html?id=kaggle-certs\">megathread</a> has every verify link.",
        r: [
          { a: "u/coffee_machine", v: 54, b: "Two minutes? I have never read a README that fast." }
        ]
      },
      {
        a: "u/senior_dev_42", v: 187,
        b: "I read the rules before the posts, as one does. Rule 3 is my favourite.",
        r: [
          { a: "u/PranjalSapkota", op: true, v: 96, b: "Rule 3 exists because of FluxApply. The story is in that post." }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 41,
        b: "Joined. Please enable notifications for every new benchmark.",
        r: [
          { a: "u/PranjalSapkota", op: true, v: 38, b: "Benchmarks over vibes, so yes, but only when there are numbers." }
        ]
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "faultbench",
    flair: "Research",
    pinned: false,
    hotRank: 1,
    date: "2026-08-15",
    dateLabel: "Aug 2026",
    votes: 1523,
    image: "images/faultbench.webp",
    imageAlt: "FaultBench-Industrial baseline run: material inputs, sorting mode over time and agent rewards",
    title: "I broke a multi-agent RL factory 5 different ways to see which recovery strategy self-heals best",
    tags: ["Multi-Agent RL", "PPO", "Fault Injection", "LLM Agents", "Benchmarking"],
    links: [
      { label: "Project page", url: "https://faultbench.pranjalsapkota.com.np/" }
    ],
    body: `
<p><strong>FaultBench-Industrial</strong> is a standardized fault-injection suite for evaluating self-healing strategies in multi-agent industrial control. The paper is submitted to IEEE Access (August 2026).</p>
<h3>What I built</h3>
<p>A benchmark that injects 5 fault types into a two-agent PPO control system:</p>
<ul>
  <li>sensor noise</li>
  <li>actuator degradation</li>
  <li>agent dropout</li>
  <li>communication loss</li>
  <li>Byzantine agents</li>
</ul>
<p>It then compares 4 recovery strategies, including a learned supervisor and an LLM replanner.</p>
<h3>How it was evaluated</h3>
<p>Across 8 seeds, with confidence intervals and effect sizes.</p>
<h3>TL;DR</h3>
<p>No single strategy dominates, and leaving severe faults uncorrected caused ~17&times; more safety violations than rule-based recovery.</p>
<p>The image is a baseline run showing material inputs, sorting mode over time and agent rewards.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 404,
        b: "Setup details for anyone who wants to dig in: a two-agent PPO control system, 5 injected fault types, 4 recovery strategies, 8 seeds. Everything else is on the <a href=\"https://faultbench.pranjalsapkota.com.np/\" target=\"_blank\" rel=\"noopener noreferrer\">project page</a>.",
        r: [
          {
            a: "u/senior_dev_42", v: 133,
            b: "~17&times; more safety violations is a big number. Compared to what?",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 121, b: "Compared to rule-based recovery: leaving severe faults uncorrected caused ~17&times; more safety violations. The bigger finding is that no single strategy dominates." }
            ]
          }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 76,
        b: "So the LLM replanner wins, right? LLMs fix everything.",
        r: [
          { a: "u/PranjalSapkota", op: true, v: 88, b: "No single strategy dominates. The LLM replanner is one of the 4 strategies, next to a learned supervisor and the others, and that's exactly why a benchmark was worth building." }
        ]
      },
      {
        a: "u/coffee_machine", v: 59,
        b: "Byzantine agents. So, group projects."
      },
      {
        a: "u/ml_paper_goblin", v: 47,
        b: "IEEE Access, nice. Good luck with the reviewers!",
        r: [
          { a: "u/PranjalSapkota", op: true, v: 31, b: "Thanks! It's submitted, so now we wait." }
        ]
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "fluxapply",
    flair: "Project",
    pinned: false,
    hotRank: 2,
    date: "2026-07-15",
    dateLabel: "Jul 2026",
    votes: 1187,
    image: "images/fluxapply.png",
    imageAlt: "FluxApply screenshot",
    title: "I built an AI resume tailor that refuses to make stuff up. AMA",
    tags: ["Next.js", "FastAPI", "LangGraph", "PostgreSQL", "Railway", "AWS S3"],
    links: [
      { label: "Live site: fluxapply.me", url: "https://www.fluxapply.me" }
    ],
    body: `
<p><strong>FluxApply</strong> is an AI-powered web app that tailors resumes and cover letters to job descriptions in seconds. It's built with FastAPI, LangGraph, PostgreSQL and Next.js.</p>
<h3>The part I care about</h3>
<p>The focus is solely on the <strong>anti-fabrication mechanism</strong>. I designed an 8-node LLM pipeline with ID-based fact matching, so it rewrites only the relevant resume content instead of inventing things.</p>
<h3>Production bits</h3>
<ul>
  <li>Google OAuth for sign-in</li>
  <li>AWS S3 storage</li>
  <li>Razorpay billing</li>
  <li>Deployed on Railway</li>
</ul>
<p>It's a production-ready SaaS product, live at <a href="https://www.fluxapply.me" target="_blank" rel="noopener noreferrer">fluxapply.me</a>. Ask me anything below.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 268,
        b: "Stack summary: <strong>Next.js</strong> frontend, <strong>FastAPI</strong> backend, <strong>LangGraph</strong> for the pipeline, <strong>PostgreSQL</strong> for data, <strong>Railway</strong> for deployment, <strong>AWS S3</strong> for storage, Google OAuth for login and Razorpay for billing.",
        r: [
          {
            a: "u/senior_dev_42", v: 144,
            b: "How does ID-based fact matching actually stop it making things up?",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 130, b: "The 8-node LLM pipeline works with ID-based fact matching: the resume content is matched by ID, and only the relevant content gets rewritten. That's the anti-fabrication mechanism, and it's the whole point of the project." }
            ]
          }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 83,
        b: "An AI that refuses to hallucinate? Revolutionary. Did you raise a seed round?",
        r: [
          { a: "u/PranjalSapkota", op: true, v: 70, b: "No round, just a pipeline with 8 nodes and a strong opinion about facts." }
        ]
      },
      {
        a: "u/coffee_machine", v: 62,
        b: "Rule 3 of the sub is basically this project, isn't it."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "mcp-react-chatbot",
    flair: "Project",
    pinned: false,
    hotRank: 3,
    date: "2026-06-20",
    dateLabel: "Jun 2026",
    votes: 468,
    image: "images/mcp-chatbot.png",
    imageAlt: "MCP ReAct Agent Chatbot screenshot",
    title: "My LangGraph ReAct agent can search the web, read files, use GitHub and Gmail through MCP",
    tags: ["LangGraph", "MCP", "Streamlit", "LangSmith", "PostgreSQL"],
    links: [
      { label: "GitHub repo", url: "https://github.com/8ven0m8/Agentic-MCP-Chatbot" }
    ],
    body: `
<p><strong>MCP ReAct Agent Chatbot</strong> is an open source project.</p>
<h3>What it does</h3>
<ul>
  <li>A ReAct agent loop in LangGraph, with conditional tool-calling edges.</li>
  <li>Tools over MCP: web search, filesystem, GitHub and Gmail.</li>
  <li>Multi-turn conversation history persisted via an async SQLite checkpointer.</li>
  <li>A Streamlit frontend with live streaming and tool-status indicators.</li>
</ul>
<p>The repo is linked below.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 142,
        b: "Stack: LangGraph for the agent loop, MCP for the tools, Streamlit for the UI, LangSmith for tracing and PostgreSQL. Conversation history is persisted with an async SQLite checkpointer. Code: <a href=\"https://github.com/8ven0m8/Agentic-MCP-Chatbot\" target=\"_blank\" rel=\"noopener noreferrer\">Agentic-MCP-Chatbot</a>.",
        r: [
          {
            a: "u/segfault_sam", v: 64,
            b: "The tool-status indicators are a nice touch. Watching an agent think is weirdly satisfying.",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 40, b: "Agreed. The Streamlit frontend streams live and shows which tool is running." }
            ]
          }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 52,
        b: "It has Gmail access. Please tell me it doesn't answer my emails for me."
      },
      {
        a: "u/rubber_duck_7", v: 33,
        b: "Reason. Act. Observe. Repeat. Same as my debugging process, minus the memory."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "smallllm",
    flair: "Project",
    pinned: false,
    hotRank: 4,
    date: "2026-06-05",
    dateLabel: "Jun 2026",
    votes: 695,
    image: "images/smallllm.webp",
    imageAlt: "SmallLLM Pathology Model screenshot",
    title: "I trained a tiny GPT-2 style LLM from scratch on pathology textbooks",
    tags: ["PyTorch", "LLM", "Transformers", "HuggingFace", "NLP"],
    links: [
      { label: "GitHub repo", url: "https://github.com/8ven0m8/SmallLLM-Pathology-Model" },
      { label: "Hugging Face profile", url: "https://huggingface.co/Pranjal888" }
    ],
    body: `
<p><strong>SmallLLM</strong> is a pathology language model, a personal project.</p>
<h3>The model</h3>
<p>A GPT-2 style decoder-only transformer in PyTorch, at 10.8M and 25M parameters, with self-attention, residual connections and layer norm written from scratch.</p>
<h3>The data</h3>
<p>I curated 52M characters from 13 pathology textbooks, cleaned the OCR artifacts and published the dataset on Hugging Face (59 public downloads).</p>
<h3>Result</h3>
<p>Validation loss of <strong>0.8794</strong> on the 25M model.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 188,
        b: "The numbers, in one place: 10.8M and 25M parameter models, 52M characters, 13 textbooks, validation loss 0.8794 on the 25M model. The dataset is on Hugging Face and the code is <a href=\"https://github.com/8ven0m8/SmallLLM-Pathology-Model\" target=\"_blank\" rel=\"noopener noreferrer\">on GitHub</a>.",
        r: [
          {
            a: "u/gpu_poor", v: 97,
            b: "From scratch, with a small parameter count. This is the way for those of us without a datacenter.",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 61, b: "Small models are great for understanding every piece: attention, residuals and layer norm all written by hand." }
            ]
          }
        ]
      },
      {
        a: "u/coffee_machine", v: 71,
        b: "Cleaning OCR artifacts from 13 textbooks sounds like the real boss fight."
      },
      {
        a: "u/ai_hype_guy", v: 38,
        b: "Only 25M parameters? My last chatbot had 25 billion and still couldn't spell pathology."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "pathogen-cnn-vs-vit",
    flair: "Research",
    pinned: false,
    hotRank: 5,
    date: "2026-05-10",
    dateLabel: "In progress",
    votes: 311,
    image: "images/pathogen_plates.png",
    imageAlt: "Pathogen detection plate images screenshot",
    title: "CNNs vs Vision Transformers on waterborne pathogen plate images [in progress]",
    tags: ["Vision Transformers", "CNN", "PyTorch", "Computer Vision"],
    links: [
      { label: "GitHub repo", url: "https://github.com/grishmghosh/Pathogen-intelligence-system" }
    ],
    body: `
<p><strong>Comparative Evaluation of CNN and Vision Transformer Architectures for Waterborne Pathogen Detection from Plate Images</strong>. This is ongoing research, and the paper is in preparation.</p>
<h3>The setup</h3>
<ul>
  <li><strong>Data:</strong> plate images of 4 waterborne pathogens: <em>E. coli</em>, <em>K. pneumoniae</em>, <em>P. aeruginosa</em> and <em>S. aureus</em>.</li>
  <li><strong>CNN models:</strong> ResNet and EfficientNet.</li>
  <li><strong>Vision Transformer models:</strong> Swin T and ConvNeXt.</li>
</ul>
<h3>The questions</h3>
<p>How does each model perform, and how robust is it? I'm evaluating generalization across different datasets and conditions.</p>
<h3>What's next</h3>
<p>This will be turned into a usable product once the paper is published.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 118,
        b: "Status: in preparation, so no results to share yet. The repo is <a href=\"https://github.com/grishmghosh/Pathogen-intelligence-system\" target=\"_blank\" rel=\"noopener noreferrer\">Pathogen-intelligence-system</a>, and I'll update this post when there is something to report.",
        r: [
          {
            a: "u/ml_paper_goblin", v: 66,
            b: "Which wins, CNN or ViT? Place your bets.",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 45, b: "Benchmarks over vibes (rule 2), so no bets until the evaluation is done." }
            ]
          }
        ]
      },
      {
        a: "u/rubber_duck_7", v: 40,
        b: "I'm just glad the plates are being evaluated by a model and not by my cooking."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "credit-card-fraud",
    flair: "Project",
    pinned: false,
    hotRank: 6,
    date: "2026-03-10",
    dateLabel: "Mar 2026",
    votes: 233,
    image: "images/fraud.png",
    imageAlt: "Credit Card Fraud Detection screenshot",
    title: "Fraud is rare, so I stacked four models and tuned the threshold",
    tags: ["XGBoost", "LightGBM", "FastAPI", "Scikit-Learn", "Render"],
    links: [
      { label: "GitHub repo", url: "https://github.com/8ven0m8/Credit-card-fraud-detection" }
    ],
    body: `
<p><strong>Credit Card Fraud Detection</strong> is a personal project.</p>
<h3>Approach</h3>
<p>A stacked ensemble of Random Forest, XGBoost, LightGBM and Logistic Regression, trained on highly imbalanced data using class weighting and undersampling.</p>
<h3>Result</h3>
<p>After threshold tuning: <strong>F1 0.85</strong> (precision 0.92, recall 0.79).</p>
<h3>Deployment</h3>
<p>Served as a FastAPI endpoint on Render.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 91,
        b: "Final numbers after threshold tuning: F1 0.85, precision 0.92, recall 0.79. Stack: Random Forest, XGBoost, LightGBM and Logistic Regression, scikit-learn, FastAPI on Render. Code is <a href=\"https://github.com/8ven0m8/Credit-card-fraud-detection\" target=\"_blank\" rel=\"noopener noreferrer\">here</a>.",
        r: [
          {
            a: "u/senior_dev_42", v: 55,
            b: "Class weighting plus undersampling plus threshold tuning. You took the imbalance seriously.",
            r: [
              { a: "u/PranjalSapkota", op: true, v: 29, b: "Highly imbalanced data will humble plain accuracy fast, so the threshold tuning mattered." }
            ]
          }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 30,
        b: "Four models in a stack? Just ask a single LLM if the transaction looks suspicious."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "vit-btech",
    flair: "Experience",
    pinned: false,
    hotRank: 7,
    date: "2023-08-01",
    dateLabel: "2023 – 2027",
    votes: 156,
    title: "Class of 2027: B.Tech in Computer Science & Engineering at VIT Vellore",
    tags: ["VIT Vellore", "B.Tech", "CSE", "Compiler Design", "Cryptography", "Reinforcement Learning"],
    links: [],
    body: `
<p><strong>B.Tech, Computer Science &amp; Engineering</strong> at VIT Vellore, 2023 to 2027.</p>
<p>Coursework spanning compiler design, cryptography and reinforcement learning, alongside independent work on agentic systems and embedded hardware.</p>
<p>What I've built outside class is in the other posts. Start with the <a href="post.html?id=independent-research">independent research</a> post.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 64,
        b: "Coursework highlights: compiler design, cryptography and reinforcement learning. The agentic systems work and the embedded hardware work happened alongside it.",
        r: [
          { a: "u/segfault_sam", v: 28, b: "Compiler design and cryptography in the same degree. Sleep is optional, I assume." }
        ]
      },
      {
        a: "u/coffee_machine", v: 35,
        b: "Four years, one coffee machine. I've been there for all of it."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "independent-research",
    flair: "Experience",
    pinned: false,
    hotRank: 8,
    date: "2025-01-01",
    dateLabel: "2025 – now",
    votes: 189,
    title: "Independent research since 2025: agentic systems, deep learning and RL, outside of coursework",
    tags: ["Agentic Systems", "Deep Learning", "Reinforcement Learning", "Research"],
    links: [],
    body: `
<p><strong>Independent Research</strong>, 2025 to now. Focus areas: agentic systems, deep learning systems and RL.</p>
<p>Outside of coursework I've built LLM orchestration tools, deep learning systems, computer vision systems and reinforcement-learning simulations.</p>
<h3>Where to see it</h3>
<ul>
  <li><a href="post.html?id=faultbench">FaultBench-Industrial</a>: multi-agent RL fault tolerance</li>
  <li><a href="post.html?id=pathogen-cnn-vs-vit">CNNs vs Vision Transformers</a>: computer vision on pathogen plates</li>
  <li><a href="post.html?id=mcp-react-chatbot">MCP ReAct chatbot</a>: LLM orchestration</li>
  <li><a href="post.html?id=smallllm">SmallLLM</a>: a language model from scratch</li>
</ul>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 77,
        b: "The list in the post is the short version: LLM orchestration tools, deep learning systems, computer vision systems and reinforcement-learning simulations. Each one links to its own write-up.",
        r: [
          { a: "u/ml_paper_goblin", v: 34, b: "Independent research without a lab budget. Respect." }
        ]
      },
      {
        a: "u/rubber_duck_7", v: 29,
        b: "It's all fun until a training run crashes at epoch 99."
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "quantum-ai-workshop",
    flair: "Certification",
    pinned: false,
    hotRank: 9,
    date: "2025-06-01",
    votes: 97,
    image: "images/quantum-ai.webp",
    imageAlt: "VIT SCOPE Workshop on Quantum Algorithms to Quantum AI Using PennyLane and Bloqade certificate",
    title: "Finished the VIT SCOPE workshop: Quantum Algorithms to Quantum AI (PennyLane + Bloqade)",
    tags: ["Quantum AI", "PennyLane", "Bloqade", "VIT SCOPE"],
    links: [
      { label: "View certificate (PDF)", url: "images/Quantum-AI.pdf" }
    ],
    body: `
<p>Certificate for the <strong>VIT SCOPE Workshop on Quantum Algorithms to Quantum AI Using PennyLane and Bloqade</strong>.</p>
<p>The certificate is in the image above, and the PDF is linked below.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 38,
        b: "Tools covered in the workshop title: PennyLane and Bloqade. The certificate PDF is linked in the post.",
        r: [
          { a: "u/coffee_machine", v: 22, b: "Is this post upvoted and downvoted at the same time until observed?" },
          { a: "u/PranjalSapkota", op: true, v: 26, b: "It collapses the moment you click an arrow." }
        ]
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "code-in-place",
    flair: "Certification",
    pinned: false,
    hotRank: 10,
    date: "2025-05-01",
    votes: 142,
    image: "images/codeinplace.png",
    imageAlt: "Stanford Code in Place certificate",
    title: "Stanford Code in Place: certificate earned",
    tags: ["Stanford", "Code in Place"],
    links: [
      { label: "Verify record", url: "https://codeinplace.stanford.edu/cip5/certificate/y3vedh" }
    ],
    body: `
<p>My <strong>Stanford Code in Place</strong> certificate. You can verify it on the Code in Place site using the link below.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 44,
        b: "The verify link takes you to the official certificate page on codeinplace.stanford.edu, so you don't have to trust my screenshot.",
        r: [
          { a: "u/senior_dev_42", v: 27, b: "A verify link on every cert post. That's how you do it." }
        ]
      },
      {
        a: "u/rubber_duck_7", v: 18,
        b: "Quack. (That means congratulations.)"
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "innovation-x",
    flair: "Certification",
    pinned: false,
    hotRank: 11,
    date: "2025-04-01",
    votes: 118,
    image: "images/innovationx.png",
    imageAlt: "INNOVATION-X Hackathon certificate",
    title: "Hackathon certificate: INNOVATION-X",
    tags: ["Hackathon", "INNOVATION-X"],
    links: [
      { label: "Verify record", url: "https://drive.google.com/file/d/11OHLaMAe9oa8TBH6hGqEM9LG_kzyJdWh/view" }
    ],
    body: `
<p>My certificate from the <strong>INNOVATION-X Hackathon</strong>. The verify link below opens the record.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 36,
        b: "Verify link is in the post. It opens the record on Google Drive.",
        r: [
          { a: "u/coffee_machine", v: 25, b: "Hackathons: where coffee is a legitimate dependency." }
        ]
      }
    ]
  },

  /* ------------------------------------------------------------------ */
  {
    id: "kaggle-certs",
    flair: "Certification",
    pinned: false,
    hotRank: 12,
    date: "2025-03-01",
    votes: 74,
    gallery: [
      { src: "images/intermediate-ml.png", alt: "Kaggle Learn certificate of completion: Intermediate Machine Learning, awarded to Pranjal Sapkota", caption: "Intermediate Machine Learning", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/intermediate-machine-learning" },
      { src: "images/ml-explainability.png", alt: "Kaggle Learn certificate of completion: Machine Learning Explainability, awarded to Pranjal Sapkota", caption: "Machine Learning Explainability", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/machine-learning-explainability" },
      { src: "images/game-ai.png", alt: "Kaggle Learn certificate of completion: Intro to Game AI and Reinforcement Learning, awarded to Pranjal Sapkota", caption: "Intro to Game AI and Reinforcement Learning", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/intro-to-game-ai-and-reinforcement-learning" },
      { src: "images/data-cleaning.png", alt: "Kaggle Learn certificate of completion: Data Cleaning, awarded to Pranjal Sapkota", caption: "Data Cleaning", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/data-cleaning" },
      { src: "images/pandas.png", alt: "Kaggle Learn certificate of completion: Pandas, awarded to Pranjal Sapkota", caption: "Pandas", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/pandas" },
      { src: "images/intro-to-machine-learning.png", alt: "Kaggle Learn certificate of completion: Intro to Machine Learning, awarded to Pranjal Sapkota", caption: "Intro to Machine Learning", link: "https://www.kaggle.com/learn/certification/pranjalsapkota/intro-to-machine-learning" },
      { src: "images/responsive-web-design.png", alt: "freeCodeCamp certificate: Legacy Responsive Web Design V8 developer certification, awarded to Pranjal Sapkota", caption: "Responsive Web Design (freeCodeCamp)", link: "https://www.freecodecamp.org/certification/Venom8/responsive-web-design" }
    ],
    title: "Kaggle Learn certs megathread (plus a freeCodeCamp one)",
    tags: ["Kaggle", "freeCodeCamp", "Pandas", "Machine Learning", "Data Cleaning"],
    links: [
      { label: "Kaggle profile", url: "https://www.kaggle.com/pranjalsapkota" }
    ],
    body: `
<p>Every Kaggle Learn certificate in one place, plus my freeCodeCamp one. Each entry has its verify link.</p>
<ol>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/intermediate-machine-learning" target="_blank" rel="noopener noreferrer">Intermediate Machine Learning</a></li>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/machine-learning-explainability" target="_blank" rel="noopener noreferrer">Machine Learning Explainability</a></li>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/intro-to-game-ai-and-reinforcement-learning" target="_blank" rel="noopener noreferrer">Intro to Game AI and Reinforcement Learning</a></li>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/data-cleaning" target="_blank" rel="noopener noreferrer">Data Cleaning</a></li>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/pandas" target="_blank" rel="noopener noreferrer">Pandas</a></li>
  <li><a href="https://www.kaggle.com/learn/certification/pranjalsapkota/intro-to-machine-learning" target="_blank" rel="noopener noreferrer">Intro to Machine Learning</a></li>
</ol>
<h3>freeCodeCamp</h3>
<ul>
  <li><a href="https://www.freecodecamp.org/certification/Venom8/responsive-web-design" target="_blank" rel="noopener noreferrer">Responsive Web Design</a></li>
</ul>
<p>The gallery below shows each certificate.</p>`,
    comments: [
      {
        a: "u/PranjalSapkota", op: true, v: 29,
        b: "Six Kaggle Learn certificates (Intermediate ML, ML Explainability, Intro to Game AI and RL, Data Cleaning, Pandas, Intro to ML) and one freeCodeCamp certificate (Responsive Web Design). The numbered list in the post links to each verify page.",
        r: [
          { a: "u/senior_dev_42", v: 21, b: "Megathreads are the correct format for this. Mods, please sticky." },
          { a: "u/PranjalSapkota", op: true, v: 19, b: "Only the welcome post gets a pin. Rules are rules." }
        ]
      },
      {
        a: "u/ai_hype_guy", v: 15,
        b: "Pandas certificate: 🐼. I'll see myself out."
      }
    ]
  }
];
