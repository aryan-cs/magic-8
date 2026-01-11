"use server";

import Groq from "groq-sdk";

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

export interface MarketOption {
  title: string;
  yesPrice: string;
  noPrice: string;
}

export interface MarketDetail {
  id: string;
  title: string;
  url: string;
  volume: string;
  isClosed: boolean;
  status: string;
  yesPrice?: string;
  noPrice?: string;
  winner?: string;
  options: MarketOption[];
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
  { max: 0.2, answer: "Don't count on it" },
  { max: 0.3, answer: "My reply is no" },
  { max: 0.4, answer: "Very doubtful" },
  { max: 0.48, answer: "Outlook not so good" },
  { max: 0.52, answer: "Ask again later" },
  { max: 0.6, answer: "Outlook good" },
  { max: 0.7, answer: "Most likely" },
  { max: 0.8, answer: "It is decidedly so" },
  { max: 1.0, answer: "It is certain" },
];

function formatCents(price: any): string {
  if (price === undefined || price === null || isNaN(parseFloat(price)))
    return "?¢";
  return `${Math.round(parseFloat(price) * 100)}¢`;
}

async function getCryptoPrice(symbol: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return parseFloat(data.price).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch (e) {
    console.error(`Error fetching price for ${symbol}:`, e);
    return null;
  }
}

function getRandomResponse(query: string, keywords: string[] = []): ReportData {
  const ANSWERS = [
    "It is certain",
    "It is decidedly so",
    "Without a doubt",
    "Yes definitely",
    "You may rely on it",
    "As I see it, yes",
    "Most likely",
    "Outlook good",
    "Yes",
    "Signs point to yes",
    "Reply hazy, try again",
    "Ask again later",
    "Better not tell you now",
    "Cannot predict now",
    "Concentrate and ask again",
    "Don't count on it",
    "My reply is no",
    "My sources say no",
    "Outlook not so good",
    "Very doubtful",
  ];
  const answer = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];

  return {
    answer,
    probability: null,
    query,
    date: new Date().toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    keywords: keywords,
    markets: [],
    reasoning:
      "No relevant prediction markets were found for this query. The Magic 8 Ball has spoken randomly.",
    verdict: answer.toUpperCase(),
  };
}

function extractKeywords(question: string): string[] {
  const stopWords = new Set([
    "will",
    "does",
    "is",
    "are",
    "can",
    "could",
    "should",
    "would",
    "do",
    "did",
    "has",
    "have",
    "was",
    "were",
    "be",
    "been",
    "being",
    "the",
    "a",
    "an",
    "in",
    "on",
    "at",
    "to",
    "by",
    "for",
    "of",
    "with",
    "if",
    "when",
    "where",
    "who",
    "what",
    "which",
    "why",
    "how",
    "as",
    "out",
    "up",
    "down",
    "about",
    "from",
  ]);

  return question
    .replace(/[?.,!;]/g, "")
    .split(/\s+/)
    .filter((w) => {
      const lower = w.toLowerCase();
      if (stopWords.has(lower)) return false;
      return /^[A-Z]/.test(w) || w.length > 2;
    })
    .slice(0, 5);
}

function calculateRelevanceScore(
  marketTitle: string,
  keywords: string[]
): number {
  const titleLower = marketTitle.toLowerCase();
  let score = 0;
  keywords.forEach((word) => {
    if (titleLower.includes(word.toLowerCase())) score += 10;
  });
  return score;
}

export async function askPolymarket(userQuestion: string): Promise<ReportData> {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  console.log(`\n--- New Request: "${userQuestion}" ---`);

  try {
    const validationCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: "system",
          content: `You are a strict grammatical classifier. 
        Determine if the input is grammatically a YES/NO question.
        Return JSON: { "isYesNo": boolean }`,
        },
        {
          role: "user",
          content: userQuestion,
        },
      ],
      model: "llama-3.1-8b-instant",
      temperature: 0,
      response_format: { type: "json_object" },
    });

    const validation = JSON.parse(
      validationCompletion.choices[0]?.message?.content || "{}"
    );

    if (validation.isYesNo === false) {
      return getRandomResponse(userQuestion, []);
    }
  } catch (e) {
    console.error("Validation Error:", e);
  }

  const keywords = extractKeywords(userQuestion);
  const searchTerms = keywords.join(" ");

  let validMarkets: any[] = [];

  try {
    const qParam = searchTerms.length > 0 ? searchTerms : userQuestion;
    const searchUrl = `https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(
      qParam
    )}&limit=30&type=event`;
    const searchRes = await fetch(searchUrl);

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      const rawEvents = Array.isArray(searchData)
        ? searchData
        : searchData.events || [];

      let candidates = rawEvents
        .map((e: any) => ({
          ...e,
          relevance: calculateRelevanceScore(e.title || "", keywords),
        }))
        .filter((e: any) => e.relevance > 0)
        .sort((a: any, b: any) => parseFloat(b.volume) - parseFloat(a.volume));

      if (candidates.length > 0) {
        const top5 = candidates.slice(0, 5);
        const hydrated = await Promise.all(
          top5.map(async (e: any) => {
            try {
              const res = await fetch(
                `https://gamma-api.polymarket.com/events/${e.id}`
              );
              return res.ok ? await res.json() : null;
            } catch {
              return null;
            }
          })
        );
        validMarkets = hydrated.filter((m) => m !== null);
      }
    }
  } catch (error) {
    console.error("Market Fetch Error:", error);
  }

  if (validMarkets.length > 0) {
    const marketDetails: MarketDetail[] = [];
    const primaryMarketEvent = validMarkets[0];
    let calculatedProb = 0.5;

    validMarkets.forEach((m: any) => {
      let yesPrice = "";
      let noPrice = "";
      let winner = "Unknown";
      const optionsList: MarketOption[] = [];

      const firstMarket = m.markets?.[0] || {};
      const isClosed =
        m.closed === true ||
        firstMarket.closed === true ||
        firstMarket.active === false;

      if (m.markets && m.markets.length > 1) {
        const sortedOptions = m.markets
          .map((sub: any) => {
            const p = JSON.parse(sub.outcomePrices || "[]");
            return {
              title: sub.groupItemTitle || sub.title,
              price: parseFloat(p[0] || "0"),
              outcomePrices: p,
            };
          })
          .sort((a: any, b: any) => b.price - a.price);

        sortedOptions.slice(0, 4).forEach((opt: any) => {
          optionsList.push({
            title: opt.title,
            yesPrice: formatCents(opt.price),
            noPrice: formatCents(1 - opt.price),
          });
        });

        if (isClosed && sortedOptions.length > 0) {
          winner =
            sortedOptions[0].price > 0.9 ? sortedOptions[0].title : "Other";
        }
      } else {
        const market = m.markets?.[0] || m;
        const outcomes = JSON.parse(market.outcomes || "[]");
        const prices = JSON.parse(market.outcomePrices || "[]");

        if (outcomes.includes("Yes") && outcomes.includes("No")) {
          const yesIdx = outcomes.indexOf("Yes");
          const noIdx = outcomes.indexOf("No");
          yesPrice = `Yes ${formatCents(prices[yesIdx])}`;
          noPrice = `No ${formatCents(prices[noIdx])}`;
          if (isClosed)
            winner = parseFloat(prices[yesIdx]) > 0.5 ? "Yes" : "No";
        } else if (outcomes.length >= 2) {
          yesPrice = `${outcomes[0]} ${formatCents(prices[0])}`;
          noPrice = `${outcomes[1]} ${formatCents(prices[1])}`;
          if (isClosed) {
            const maxP = Math.max(...prices.map((p: any) => parseFloat(p)));
            const winnerIdx = prices.findIndex(
              (p: any) => parseFloat(p) === maxP
            );
            winner = outcomes[winnerIdx] || "Unknown";
          }
        }
      }

      marketDetails.push({
        id: m.id,
        title: m.title,
        url: `https://polymarket.com/event/${m.slug}`,
        volume: `$${Math.round(parseFloat(m.volume || "0")).toLocaleString()}`,
        status: isClosed ? "Closed" : "Active",
        isClosed,
        yesPrice: optionsList.length > 0 ? undefined : yesPrice,
        noPrice: optionsList.length > 0 ? undefined : noPrice,
        winner: isClosed ? winner : undefined,
        options: optionsList,
      });
    });

    const pm = primaryMarketEvent;
    if (pm.markets && pm.markets.length > 1) {
      const prices = pm.markets.map((sub: any) => {
        const p = JSON.parse(sub.outcomePrices || "[]");
        return parseFloat(p[0] || "0");
      });
      calculatedProb = Math.max(...prices);
    } else {
      const m = pm.markets?.[0] || pm;
      const prices = JSON.parse(m.outcomePrices || "[]");
      const outcomes = JSON.parse(m.outcomes || "[]");
      if (outcomes.includes("Yes")) {
        calculatedProb = parseFloat(prices[outcomes.indexOf("Yes")] || "0");
      } else {
        calculatedProb = parseFloat(prices[0] || "0");
      }
    }

    const matchMap = PROBABILITY_MAP.find((m) => calculatedProb <= m.max);
    const answer = matchMap ? matchMap.answer : "Uncertain";

    let cryptoContext = "";
    const lowerQ = userQuestion.toLowerCase();
    if (lowerQ.includes("bitcoin") || lowerQ.includes("btc")) {
      const price = await getCryptoPrice("BTCUSDT");
      if (price) cryptoContext += `Current Bitcoin (BTC) Price: $${price}\n`;
    }

    const marketContextLines = marketDetails
      .slice(0, 3)
      .map((m) => {
        if (m.options.length > 0)
          return `ID: ${m.id} Title: "${m.title}" (Group Market)`;
        return `ID: ${m.id} Title: "${m.title}" Status: ${
          m.status
        } Winner/Price: ${m.isClosed ? m.winner : m.yesPrice}`;
      })
      .join("\n");

    let finalReasoning = `Based on the top market "${validMarkets[0].title}".`;

    try {
      const reasoningCompletion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are a prediction market analyst. Today is ${today}.
                ${
                  cryptoContext
                    ? "REAL-TIME MARKET DATA:\n" + cryptoContext
                    : ""
                }
                Task: Explain the probability (${(calculatedProb * 100).toFixed(
                  1
                )}%) derived from the market data below.
                Keep it concise (1-2 sentences).`,
          },
          {
            role: "user",
            content: `User Question: "${userQuestion}"\n\nMarkets:\n${marketContextLines}`,
          },
        ],
        model: "llama-3.1-8b-instant",
        temperature: 0.5,
        max_tokens: 150,
      });
      finalReasoning =
        reasoningCompletion.choices[0]?.message?.content || finalReasoning;
    } catch (e) {
      console.error("Reasoning Error:", e);
    }

    return {
      answer,
      probability: calculatedProb,
      query: userQuestion,
      date: today,
      keywords,
      markets: marketDetails,
      reasoning: finalReasoning,
      verdict: answer.toUpperCase(),
    };
  }

  return getRandomResponse(userQuestion, keywords);
}
