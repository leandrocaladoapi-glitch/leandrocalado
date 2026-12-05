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
            <section className="bg-[#0d0d0d] border-y border-white/10 py-10 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">New this week</p><div className="grid md:grid-cols-2 gap-6 mt-4"><a href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-score" target="_blank" rel="noopener" className="block border border-[#F27D26]/40 p-6"><strong className="text-white text-xl">Free tool: score your AI agent's security</strong><span className="block text-gray-400 mt-2">10 harness checks and a scan of your MCP or Claude Code settings file for unpinned servers and broad permissions. Runs in your browser.</span><span className="block text-[#F27D26] mt-3">Get your score on Hugging Face →</span></a><a href="/ai-agent-reliability/stop-duplicate-agent-actions-after-timeout" className="block border border-white/15 p-6"><strong className="text-white text-xl">How to stop an AI agent from duplicating actions after a timeout</strong><span className="block text-gray-400 mt-2">Why a retried tool call sends a second refund or a second email, and the idempotency pattern that prevents it.</span><span className="block text-[#F27D26] mt-3">Read the article →</span></a></div></div></section>
            <section className="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div className="max-w-7xl mx-auto"><p className="text-[#F27D26] text-xs uppercase tracking-widest">New free Python incident lab</p><h2 className="text-2xl text-white mt-2">AI Agent Reliability Engineering</h2><p className="text-gray-400 mt-2">Reproduce duplicate actions after a timeout. Test contracts, restart recovery and concurrent delivery.</p><a href="/books/ai-agent-reliability-engineering" className="inline-block mt-4 text-[#F27D26] underline">Run the free lab and read the opening chapters →</a></div></section>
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
