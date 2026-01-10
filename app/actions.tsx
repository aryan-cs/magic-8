'use server';

import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// --- Types ---
export interface MarketDetail {
  id: string;
  title: string;
  url: string;
  volume: string;
  isClosed: boolean;
  yesPrice?: string; 
  noPrice?: string;  
  winner?: string;   
}

export interface ReportData {
  answer: string;
  probability: number | null;
  query: string;
  date: string;
  keywords: string[];
  markets: MarketDetail[];
  reasoning: string;
  verdict: string;
}

const PROBABILITY_MAP = [
  { max: 0.20, answer: "Don't count on it" },
  { max: 0.30, answer: "My reply is no" },
  { max: 0.40, answer: "Very doubtful" },
  { max: 0.48, answer: "Outlook not so good" },
  { max: 0.52, answer: "Ask again later" }, 
  { max: 0.60, answer: "Outlook good" },
  { max: 0.70, answer: "Most likely" },
  { max: 0.80, answer: "It is decidedly so" },
  { max: 1.00, answer: "It is certain" },
];

function formatCents(price: number): string {
  if (price === undefined || price === null) return "?¢";
  return `${Math.round(price * 100)}¢`;
}

function getRandomResponse(query: string, keywords: string[] = [], reason: string = "The Magic 8 Ball has spoken randomly."): ReportData {
  const ANSWERS = [
    "It is certain", "It is decidedly so", "Without a doubt", "Yes definitely", "You may rely on it",
    "As I see it, yes", "Most likely", "Outlook good", "Yes", "Signs point to yes",
    "Reply hazy, try again", "Ask again later", "Better not tell you now", "Cannot predict now", "Concentrate and ask again",
    "Don't count on it", "My reply is no", "My sources say no", "Outlook not so good", "Very doubtful"
  ];
  const answer = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
  
  return {
    answer,
    probability: null,
    query,
    date: new Date().toLocaleDateString("en-US", { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
    keywords: keywords,
    markets: [],
    reasoning: `No relevant prediction markets were found for this query. ${reason}`,
    verdict: answer.toUpperCase()
  };
}

function extractKeywords(question: string): string[] {
  const stopWords = new Set([
    'will', 'does', 'is', 'are', 'can', 'could', 'should', 'would', 
    'do', 'did', 'has', 'have', 'was', 'were', 'be', 'been', 'being',
    'the', 'a', 'an', 'in', 'on', 'at', 'to', 'by', 'for', 'of', 'with', 
    'if', 'when', 'where', 'who', 'what', 'which', 'why', 'how',
    'as', 'out', 'up', 'down', 'about', 'from'
  ]);
  
  return question
    .replace(/[?.,!;]/g, '')
    .split(/\s+/)
    .filter(w => {
      const lower = w.toLowerCase();
      if (stopWords.has(lower)) return false;
      return /^[A-Z]/.test(w) || w.length > 2;
    })
    .slice(0, 5); 
}

function calculateRelevanceScore(marketTitle: string, keywords: string[]): number {
  const titleLower = marketTitle.toLowerCase();
  let score = 0;
  keywords.forEach(word => {
    if (titleLower.includes(word.toLowerCase())) score += 10;
  });
  return score;
}

export async function askPolymarket(userQuestion: string): Promise<ReportData> {
  const today = new Date().toLocaleDateString("en-US", { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  console.log(`\n--- New Request: "${userQuestion}" ---`);

  // 1. Validate Question
  try {
    const validationCompletion = await groq.chat.completions.create({
      messages: [{
        role: "system",
        content: `You are a strict grammatical classifier. 
        Determine if the input is grammatically a YES/NO question.
        Return JSON: { "isYesNo": boolean }`
      }, {
        role: "user",
        content: userQuestion
      }],
      model: "llama-3.1-8b-instant",
      temperature: 0,
      response_format: { type: "json_object" }
    });

    const validation = JSON.parse(validationCompletion.choices[0]?.message?.content || "{}");
    
    if (validation.isYesNo === false) {
        return getRandomResponse(userQuestion, [], "The Magic 8 Ball only answers Yes or No questions.");
    }
  } catch (e) {
    console.error("Validation Error:", e);
  }

  // 2. Extract Keywords & Search
  const keywords = extractKeywords(userQuestion);
  const searchTerms = keywords.join(" ");
  console.log(`Keywords: [${keywords}]`);

  let validMarkets: any[] = [];

  try {
    const qParam = searchTerms.length > 0 ? searchTerms : userQuestion;
    const searchUrl = `https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(qParam)}&limit=30&type=event`;
    const searchRes = await fetch(searchUrl);
    
    if (searchRes.ok) {
      const searchData = await searchRes.json();
      const rawEvents = Array.isArray(searchData) ? searchData : (searchData.events || []);
      
      // Relevance Sort
      let candidates = rawEvents
        .map((e: any) => ({ ...e, relevance: calculateRelevanceScore(e.title || "", keywords) }))
        .filter((e: any) => e.relevance > 0)
        .sort((a: any, b: any) => {
            // Sort primarily by relevance, secondarily by volume
            if (a.relevance !== b.relevance) return b.relevance - a.relevance;
            return parseFloat(b.volume || "0") - parseFloat(a.volume || "0");
        }); 
        
      if (candidates.length > 0) {
        // Hydrate the Top 3 to get prices
        const top3 = candidates.slice(0, 3);
        const hydrated = await Promise.all(top3.map(async (e: any) => {
            try {
                const res = await fetch(`https://gamma-api.polymarket.com/events/${e.id}`);
                return res.ok ? await res.json() : null;
            } catch { return null; }
        }));
        validMarkets = hydrated.filter(m => m !== null);
      }
    }
  } catch (error) {
    console.error("Market Fetch Error:", error);
  }

  // 3. Direct Logic (No Analysis LLM)
  if (validMarkets.length > 0) {
    const marketDetails: MarketDetail[] = [];
    
    // Pick the most relevant market (first in sorted list)
    const bestMarket = validMarkets[0];
    const bestMarketData = bestMarket.markets?.[0] || bestMarket;
    
    // Process all markets for display list
    validMarkets.forEach((m: any, idx: number) => {
        const market = m.markets?.[0] || m;
        const outcomes = JSON.parse(market.outcomes || "[]");
        const prices = JSON.parse(market.outcomePrices || "[]");
        const isClosed = market.closed === true || market.active === false;
        
        let yesPrice = "";
        let noPrice = "";
        let winner = "Unknown";
        
        if (outcomes.includes("Yes") && outcomes.includes("No")) {
            const yesIndex = outcomes.indexOf("Yes");
            const noIndex = outcomes.indexOf("No");
            yesPrice = `Yes ${formatCents(prices[yesIndex])}`;
            noPrice = `No ${formatCents(prices[noIndex])}`;
            if (isClosed) winner = parseFloat(prices[yesIndex]) > 0.5 ? "Yes" : "No";
        } else if (outcomes.length >= 2) {
            yesPrice = `${outcomes[0]} ${formatCents(prices[0])}`;
            noPrice = `${outcomes[1]} ${formatCents(prices[1])}`;
            if (isClosed) {
                const maxPrice = Math.max(...prices.map((p: any) => parseFloat(p)));
                const winnerIdx = prices.findIndex((p: any) => parseFloat(p) === maxPrice);
                winner = outcomes[winnerIdx] || "Unknown";
            }
        }

        marketDetails.push({
            id: `[${(idx + 1).toString().padStart(2, '0')}]`,
            title: m.title,
            url: `https://polymarket.com/event/${m.slug}`,
            volume: `$${Math.round(parseFloat(m.volume || "0")).toLocaleString()}`,
            status: isClosed ? "Closed" : "Active",
            isClosed,
            yesPrice: isClosed ? undefined : yesPrice,
            noPrice: isClosed ? undefined : noPrice,
            winner: isClosed ? winner : undefined
        });
    });

    // 4. Calculate Probability from Best Market
    const bestOutcomes = JSON.parse(bestMarketData.outcomes || "[]");
    const bestPrices = JSON.parse(bestMarketData.outcomePrices || "[]");
    let prob = 0.5; // Default uncertain

    const isBestClosed = bestMarketData.closed === true || bestMarketData.active === false;

    if (isBestClosed) {
        // If closed, check if Yes won
        if (bestOutcomes.includes("Yes")) {
            const yesIdx = bestOutcomes.indexOf("Yes");
            prob = parseFloat(bestPrices[yesIdx]) > 0.5 ? 1.0 : 0.0;
        } else {
            // For non-standard markets, assume first option is the "Yes/Positive" analog for now, 
            // or just rely on the winning outcome having price ~1.
             const maxPrice = Math.max(...bestPrices.map((p: any) => parseFloat(p)));
             prob = maxPrice > 0.9 ? 1.0 : 0.0;
        }
    } else {
        // If active, use Yes price
        if (bestOutcomes.includes("Yes")) {
            const yesIdx = bestOutcomes.indexOf("Yes");
            prob = parseFloat(bestPrices[yesIdx]);
        } else {
            // Fallback for multi-choice: use the highest probability option
            prob = Math.max(...bestPrices.map((p: any) => parseFloat(p)));
        }
    }

    const matchMap = PROBABILITY_MAP.find(m => prob <= m.max);
    const answer = matchMap ? matchMap.answer : "Uncertain";

    return {
        answer,
        probability: prob,
        query: userQuestion,
        date: today,
        keywords,
        markets: marketDetails,
        reasoning: `The verdict is based on the top matching market: "${bestMarket.title}".`,
        verdict: answer.toUpperCase()
    };
  }

  return getRandomResponse(userQuestion, keywords);
}