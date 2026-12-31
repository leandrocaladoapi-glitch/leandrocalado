import { useState, useEffect } from "react";
import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import About from "./components/About";
import Ecosystem from "./components/Ecosystem";
import Books from "./components/Books";
import BooksCatalog from "./components/BooksCatalog";
import Articles from "./components/Articles";
import Timeline from "./components/Timeline";
import Honors from "./components/Honors";
import Contact from "./components/Contact";
import Hubs from "./components/Hubs";
import { AICrimeSpotlight } from "./components/AICrimeFiles";
import { Language, translations } from "./translations";
import { ExternalLink } from "lucide-react";
import { AI_CRIME_BASE_PATH, getAICrimeLanguageFromPath, getLocalizedAICrimePath, normalizeAICrimePath } from "./aiCrimeData";
import { aiCrimeUi } from "./aiCrimeI18n";

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(true);
  const [language, setLanguage] = useState<Language>(() => typeof window === "undefined" ? "en" : (getAICrimeLanguageFromPath(window.location.pathname) ?? "en"));
  const [currentPath, setCurrentPath] = useState<string>(() => typeof window === "undefined" ? "/" : window.location.pathname);

  useEffect(() => {
    const updatePath = () => {
      setCurrentPath(window.location.pathname);
      const routeLanguage = getAICrimeLanguageFromPath(window.location.pathname);
      if (normalizeAICrimePath(window.location.pathname).startsWith(AI_CRIME_BASE_PATH)) {
        setLanguage(routeLanguage ?? "en");
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    };

    updatePath();
    window.addEventListener("popstate", updatePath);
    return () => window.removeEventListener("popstate", updatePath);
  }, []);

  const toggleTheme = () => {
    setIsDark(!isDark);
  };

  const navigate = (path: string) => {
    window.history.pushState({}, "", path);
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const changeLanguage = (nextLanguage: Language) => {
    setLanguage(nextLanguage);
    if (normalizeAICrimePath(currentPath).startsWith(AI_CRIME_BASE_PATH)) {
      const localizedPath = getLocalizedAICrimePath(currentPath, nextLanguage);
      window.history.pushState({}, "", localizedPath);
      setCurrentPath(localizedPath);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const navTranslations = translations[language].navbar;

  const footerTagline = language === "pt" ? "Engenheiro de Dados • Autor Técnico Internacional" :
                        language === "en" ? "Data Engineer • International Technical Author" :
                        language === "es" ? "Ingeniero de Datos • Autor Técnico Internacional" :
                        language === "fr" ? "Ingénieur de Données • Auteur Technique International" :
                        language === "it" ? "Data Engineer • Autore Tecnico Internazionale" :
                        "データエンジニア • インターナショナル技術著者";

  const footerRights = language === "pt" ? "Todos os direitos reservados." :
                       language === "en" ? "All rights reserved." :
                       language === "es" ? "Todos los derechos reservados." :
                       language === "fr" ? "Tous droits réservés." :
                       language === "it" ? "Tutti i diritti riservati." :
                       "無断転載を禁じます。";

  const consultingLabel = language === "pt" ? "Consultoria" :
                          language === "es" ? "Consultoría" :
                          language === "fr" ? "Conseil" :
                          language === "it" ? "Consulenza" :
                          language === "ja" ? "コンサルティング" : "Consulting";

  const startHereLabel = language === "pt" ? "Comece Por Aqui" :
                         language === "es" ? "Empieza Aquí" :
                         language === "fr" ? "Commencer Ici" :
                         language === "it" ? "Inizia Qui" :
                         language === "ja" ? "ここから始める" : "Start Here";

  const normalizedPath = currentPath.toLowerCase().replace(/\/$/, "") || "/";
  const isBooksRoute = normalizedPath === "/books" || normalizedPath === "/livros";

  return (
    <div
      className={`min-h-screen transition-colors duration-500 font-sans ${
        isDark ? "bg-[#0A0A0A] text-[#F5F5F0]" : "bg-[#F5F5F0] text-[#0A0A0A]"
      }`}
    >
      <Navbar 
        isDark={isDark} 
        toggleTheme={toggleTheme} 
        language={language} 
        setLanguage={changeLanguage}
        currentPath={currentPath}
        onNavigate={navigate}
      />

      <main className="relative pt-20">
        {currentPath === "/" || currentPath === "" ? (
          <>
            <Hero isDark={isDark} language={language} />
            <section className="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">Skills pack for Claude, US$ 9</p><h2 className="text-2xl text-white mt-2">166 Claude skills for finding buyers, setting a price and selling online</h2><p className="text-gray-400 mt-2">Each skill is a text file that gives your agent one job: check if an idea has buyers, do the math on a price, write the opening lines of a video. Eight playbooks tell you which one to run first. You download one ZIP and pay by card, PayPal or USDC. The skills give you the steps; they do not guarantee sales.</p><p className="mt-4 space-x-6"><a href="https://leandrocaladoferreira.com/income-skills?src=home-pack#pack" className="inline-block bg-[#F27D26] text-black font-bold px-5 py-3 rounded">Get the 166 skills for US$ 9</a><a href="https://leandrocaladoferreira.com/income-skills?src=home-pack" className="inline-block text-[#F27D26] underline">See how I test them, one by one →</a></p></div></section>
            <section className="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">New book — available now</p><h2 className="text-2xl text-white mt-2">Contain the Agent: AI Agent Security, Sandboxing, Egress Control, Monitoring, and Liability</h2><p className="text-gray-400 mt-2">Read Chapter 1 free (with the Python lab and the one-page containment checklist), then get the full book on Amazon for US$ 9.99.</p><p className="mt-4 space-x-6"><a href="https://leandrocaladoferreira.com/agent-guardrail-kit?src=home" className="inline-block text-[#F27D26] underline">Free Agent Guardrail Kit →</a><a href="https://leandrocaladoferreira.com/income-skills?src=home" className="inline-block text-[#F27D26] underline">Which Claude skills make real money? I am ranking them →</a><a href="https://leandrocaladoferreira.com/remote-data-engineer-jobs?src=home" className="inline-block text-[#F27D26] underline">Remote data engineer jobs, open today →</a><a href="https://leandrocaladoferreira.com/books/contain-the-agent-sample?src=home" className="inline-block text-[#F27D26] underline">Read the free sample →</a><a href="https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=home" className="inline-block text-[#F27D26] underline">Get the full book on Amazon — US$ 9.99 →</a><a href="https://leandrocaladoferreira.com/oracle.html?src=home" className="inline-block text-[#F27D26] underline">Free Data Agent Oracle →</a><a href="https://leandrocaladoferreira.com/go/bundle?src=home" className="inline-block text-[#F27D26] underline">Production Data Agents — Field Bundle (checklists + config pack) — US$ 49 →</a></p><p className="text-gray-400 mt-5 text-sm uppercase tracking-widest">Para engenheiros de dados no Brasil</p><ul className="mt-2 space-y-2 text-gray-300"><li><a href="https://leandrocaladoferreira.com/vagas?src=home" className="underline hover:text-[#F27D26]">Vagas remotas para engenheiro de dados em dólar (conferidas todo dia)</a></li><li><a href="https://leandrocaladoferreira.com/empresas-que-contratam-brasileiros-remoto?src=home" className="underline hover:text-[#F27D26]">Empresas que contratam brasileiros para trabalho remoto</a></li><li><a href="https://leandrocaladoferreira.com/prompt-chatgpt-curriculo?src=home" className="underline hover:text-[#F27D26]">Prompt para o ChatGPT analisar e melhorar o currículo</a></li><li><a href="https://leandrocaladoferreira.com/podcast-vagas-gringa?src=home" className="underline hover:text-[#F27D26]">Podcast Vagas da Gringa (toda semana)</a></li><li><a href="https://leandrocaladoferreira.com/aulas-etl-com-agentes?src=home" className="underline hover:text-[#F27D26]">Guia grátis + cursos gravados: ETL com agentes de IA</a></li></ul></div></section>
            <section className="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">Where to follow</p><h2 className="text-2xl text-white mt-2">Published everywhere engineers read</h2><ul className="mt-4 grid gap-2 text-gray-300 sm:grid-cols-2 lg:grid-cols-3"><li><a href="https://www.amazon.com/author/leandrocalado" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Amazon author page</strong> — 116+ technical books</a></li><li><a href="https://www.linkedin.com/in/lcaladoferreira/" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>LinkedIn</strong> — USD remote jobs every Monday + hot takes</a></li><li><a href="https://dev.to/leandrocaladoapiglitch" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Dev.to</strong> — articles on agents and data</a></li><li><a href="https://huggingface.co/lcaladoferreira" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Hugging Face</strong> — datasets and Spaces on trending papers</a></li><li><a href="https://www.youtube.com/@LeandroCaladoF" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>YouTube</strong> — daily Shorts</a></li><li><a href="https://www.instagram.com/leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Instagram</strong> — reels and carousels</a></li><li><a href="https://www.tiktok.com/@euvivantagem0" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>TikTok</strong> — daily cuts</a></li><li><a href="https://bsky.app/profile/lcalado.bsky.social" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Bluesky</strong> — hot takes</a></li><li><a href="https://x.com/leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>X</strong> — threads</a></li><li><a href="https://leandrocaladof.substack.com" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Substack</strong> — newsletter</a></li><li><a href="https://leandrocaladof.hashnode.dev" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Hashnode</strong> — articles</a></li><li><a href="https://hackernoon.com/u/leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>HackerNoon</strong> — strongest article of the week</a></li><li><a href="https://news.ycombinator.com/user?id=leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Hacker News</strong> — discussions</a></li><li><a href="https://www.producthunt.com/@leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Product Hunt</strong> — launches</a></li><li><a href="https://www.indiehackers.com/leandrocaladof" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Indie Hackers</strong> — building in public</a></li><li><a href="https://pt.quora.com/profile/Leandro-Calado-Ferreira" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Quora</strong> — answers (PT)</a></li><li><a href="https://br.pinterest.com/leandrocaladof/" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Pinterest</strong> — pins</a></li><li><a href="https://leandrocaladoferreira.com/podcast-vagas-gringa?src=home" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]"><strong>Podcast Vagas da Gringa</strong> — weekly, in Portuguese</a></li></ul></div></section>
            <section className="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">New free Python incident lab</p><h2 className="text-2xl text-white mt-2">AI Agent Reliability Engineering</h2><p className="text-gray-400 mt-2">Reproduce duplicate actions after a timeout. Test contracts, restart recovery and concurrent delivery.</p><a href="/books/ai-agent-reliability-engineering" className="inline-block mt-4 text-[#F27D26] underline">Run the free lab and read the opening chapters →</a><p className="text-gray-400 mt-3">Before an agent reaches production, run the <a href="/harness-engineering/ai-agent-security-checklist" className="underline hover:text-[#F27D26]">10 security checks for AI agents</a>, then read how <a href="/ai-agents" className="underline hover:text-[#F27D26]">MCP, orchestration and governance work in production</a>.</p><p className="text-gray-400 mt-5 text-sm uppercase tracking-widest">New this week</p><ul className="mt-2 space-y-2 text-gray-300"><li><a href="/trend-radar" className="underline hover:text-[#F27D26]"><strong>New, free, updated daily: Trend Radar</strong>, the 28-day attention forecast for 180+ AI tools, gadgets, viral products, games and coins (TimesFM + Wikipedia data, with its own track record)</a></li><li><a href="/trend-radar/sector/data-and-ai-engineering" className="underline hover:text-[#F27D26]">Data engineering and AI trends: is DuckDB, MCP or Apache Iceberg gaining or losing attention? 28-day forecast, rebuilt daily</a></li><li><a href="/data-engineering/text-to-sql-leaderboards-vs-your-warehouse" className="underline hover:text-[#F27D26]">Text-to-SQL is solved on leaderboards and unsolved in your warehouse: 30 questions, 30/30 right on a clean schema, 2/30 on a real one (runnable test)</a></li><li><a href="/data-engineering/mcp-database-injection-kit" className="underline hover:text-[#F27D26]">Wrapping your database in MCP brought SQL injection back: scan your MCP server and fire 5 payloads at it (free kit)</a></li><li><a href="/harness-engineering/mcp-vs-cli-agent-database-access" className="underline hover:text-[#F27D26]">MCP vs CLI for agent database access: the same 5 destructive queries through both, and what actually stopped them</a></li><li><a href="/harness-engineering/claude-md-is-not-a-guardrail" className="underline hover:text-[#F27D26]">Your CLAUDE.md is not a guardrail: audit which rules are only text, plus a hook tested on 22 tool calls</a></li><li><a href="/bounties/sql-write-gate" className="underline hover:text-[#F27D26]">New bounty board: build a SQL write gate for AI data agents that passes 29 tests (a regex gate passes 19)</a></li><li><a href="/harness-engineering/freehand-agent-harness-data-agents-gate" className="underline hover:text-[#F27D26]">Microsoft's Freehand paper says the best agent harness decides the least. Keep the write gate anyway (runnable test)</a></li><li><a href="https://huggingface.co/spaces/lcaladoferreira/agent-write-access-policy" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]">The agent didn't go rogue, the token did: run the same agent SQL with and without a write-access policy (free, in the browser)</a></li><li><a href="/data-engineering/agent-least-privilege-kit" className="underline hover:text-[#F27D26]">If your agent logs in as you, your audit log is fiction: free least-privilege GRANT kit for data agents</a></li><li><a href="/data-engineering/pipeline-replay-test-kit" className="underline hover:text-[#F27D26]">Your AI-written pipeline passes once. Replay it: free replay test kit for SQL load steps</a></li><li><a href="/ai-agent-reliability/stop-duplicate-agent-actions-after-timeout" className="underline hover:text-[#F27D26]">How to stop an AI agent from repeating an action after a timeout</a></li><li><a href="/harness-engineering/archived-mcp-servers-ai-coding-agents" className="underline hover:text-[#F27D26]">Why AI coding agents still install archived MCP servers</a></li><li><a href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-scorecard" target="_blank" rel="noopener" className="underline hover:text-[#F27D26]">Score your agent harness on 10 security controls (free, in the browser)</a></li></ul><p className="text-gray-400 mt-5 text-sm uppercase tracking-widest">Free pocketbooks, read online</p><ul className="mt-2 space-y-2 text-gray-300"><li><a href="/books/mcp-in-production-2026" className="underline hover:text-[#F27D26]">MCP in Production 2026: stateless servers, tasks and OAuth scopes</a></li><li><a href="/books/from-demo-to-production" className="underline hover:text-[#F27D26]">From Demo to Production: evals, observability and rollback for agents</a></li><li><a href="/books/agentic-data-engineering-practice" className="underline hover:text-[#F27D26]">Agentic Data Engineering: agents that build and fix pipelines</a></li></ul><p className="text-gray-400 mt-5 text-sm uppercase tracking-widest">Data agents on Databricks</p><ul className="mt-2 space-y-2 text-gray-300"><li><a href="/books/harness-engineering-data-agents-databricks" className="underline hover:text-[#F27D26]">Can your Databricks data agent be trusted near production? Take the 4-question test</a></li><li><a href="/data-engineering/duckdb-vs-pyspark-ai-data-agent" className="underline hover:text-[#F27D26]">DuckDB vs PySpark for a data agent: I timed both on the same 20 tool calls</a></li></ul></div></section>
            <About isDark={isDark} language={language} />
            <Ecosystem isDark={isDark} language={language} onNavigate={navigate} />
            <Books isDark={isDark} language={language} onNavigate={navigate} />
            <AICrimeSpotlight language={language} onNavigate={navigate} />
            <Articles isDark={isDark} language={language} />
            <Timeline isDark={isDark} language={language} />
            <Honors isDark={isDark} language={language} />
            <Contact isDark={isDark} language={language} />
          </>
        ) : isBooksRoute ? (
          <BooksCatalog isDark={isDark} language={language} onNavigate={navigate} onLanguageChange={changeLanguage} />
        ) : (
          <Hubs 
            isDark={isDark} 
            language={language} 
            currentPath={currentPath} 
            onNavigate={navigate} 
          />
        )}
      </main>

      <footer
        className={`py-16 border-t ${
          isDark ? "bg-[#0F0F0F] border-[#2A2A2A]" : "bg-white border-[#E5E5DF]"
        }`}
      >
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-start gap-6 pb-10 border-b border-gray-500/5">
            <div className="text-left">
              <p 
                className="text-2xl font-light italic leading-none mb-1 text-[#F27D26]"
                style={{ fontFamily: "'Georgia', serif" }}
              >
                Leandro Calado Ferreira
              </p>
              <p className="text-[10px] uppercase tracking-wider opacity-60 mt-1 font-mono">
                {footerTagline}
              </p>
            </div>

            <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[10px] uppercase tracking-widest font-mono font-bold">
              <button 
                onClick={() => navigate("/about")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {navTranslations.about}
              </button>
              <button 
                onClick={() => navigate("/start-here")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {navTranslations.ecosystem}
              </button>
              <button 
                onClick={() => navigate("/books")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {navTranslations.books}
              </button>
              <button
                onClick={() => navigate(getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language))}
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {aiCrimeUi[language].seriesLabel}
              </button>
              <button
                onClick={() => navigate("/articles")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {navTranslations.articles}
              </button>
              <button 
                onClick={() => navigate("/consulting")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {consultingLabel}
              </button>
              <button 
                onClick={() => navigate("/start-here")} 
                className="hover:text-[#F27D26] transition-colors cursor-pointer focus:outline-none"
              >
                {startHereLabel}
              </button>
            </nav>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 mt-8 text-[11px] opacity-50 font-mono">
            <span>
              © {new Date().getFullYear()} Leandro Calado Ferreira. {footerRights}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <a
                href="https://github.com/lcaladoferreira"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                GitHub <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
              <a
                href="https://huggingface.co/lcaladoferreira"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                Hugging Face <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
              <a
                href="/feed.xml"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                RSS
              </a>
              <a
                href="https://www.linkedin.com/in/lcaladoferreira/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                LinkedIn <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
              <a
                href="https://leandrocalado.jusbrasil.com.br/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                Jusbrasil <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
              <a
                href="https://leandrocaladoferreira.medium.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                Medium <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
              <a
                href="http://lattes.cnpq.br/0050162670485497"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F27D26] transition-colors inline-flex items-center gap-1 font-bold uppercase tracking-wider"
              >
                Lattes <ExternalLink className="w-3 h-3 text-[#F27D26]" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
