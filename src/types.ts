export interface Book {
  id: string;
  title: string;
  category: "ia" | "dados" | "automacao" | "direito" | "internacional";
  asin?: string;
  isbn?: string;
  description: string;
  lang: "Português" | "Inglês" | "Espanhol" | "Alemão";
  coverEmoji: string;
  link: string;
  /** Book page on this site, when one exists. */
  page?: string;
}

export interface Article {
  title: string;
  platform: "Jusbrasil" | "Medium" | "Issuu";
  category: "IA & Direito" | "IA & Automação" | "Engenharia de Dados" | "Power BI & DAX" | "Direito & Sociedade" | "Internacional & Aviação";
  views?: string;
  claps?: string;
  link: string;
  excerpt?: string;
}

export interface TimelineItem {
  period: string;
  role: string;
  organization: string;
  description: string;
  type: "academic" | "professional";
  location?: string;
  skills?: string[];
  bullets?: string[];
  logoText?: string;
  subType?: string;
}

export interface AuthorityProof {
  iconName: string;
  value: string;
  label: string;
}

export interface ThemeDomain {
  id: string;
  title: string;
  desc: string;
}
