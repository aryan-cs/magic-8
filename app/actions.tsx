'use server';

import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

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

const NO_MARKET_ANSWERS = [
  "I don't know man.",
  "Give me a break.",
  "Sometimes, the answer lies within our soul...",
  "i forgor 💀" 
];

// Helper to format 0.6412 -> "64c"
function formatCents(price: number): string {
  if (price === undefined || price === null) return "?c";
  return `${Math.round(price * 100)}c`;
}

export async function askPolymarket(userQuestion: string, k: number = 3): Promise<string> {
  // START LOGGING BLOCK
  console.log("\n#########################################################################\n");
  console.log(`Query: "${userQuestion}"`);

  try {
    const today = new Date().toISOString().split('T')[0];

    // 1. LLM: Search Query
    const queryCompletion = await groq.chat.completions.create({
      messages: [{
        role: "system",
        content: `You are a search query generator for a prediction market. 
        Convert the user's question into 2-3 essential keywords. 
        - Remove stop words (will, the, vs).
        - Focus on unique entities (Names, Teams).
        - DO NOT use quotes.
        
        Example: "Will the Celtics beat the Raptors?" -> Celtics Raptors
        Return ONLY the string.`
      }, {
        role: "user",
        content: userQuestion
      }],
      model: "llama-3.1-8b-instant",
      temperature: 0,
    });

    let searchQuery = queryCompletion.choices[0]?.message?.content?.trim() || userQuestion;
    const cleanQuery = searchQuery.replace(/['"]/g, '');
    
    console.log(`Generated API Keywords: "${cleanQuery}"`);

    if (!cleanQuery || cleanQuery.length < 2) {
      console.log("Error: Query too short.");
      console.log("\n#########################################################################\n");
      return getRandomFallback();
    }

    // 2. POLYMARKET: Public Search
    const searchUrl = `https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(cleanQuery)}&limit=${k}&type=event`;
    console.log(`Fetching URL: ${searchUrl}`);
    
    const searchRes = await fetch(searchUrl);
    if (!searchRes.ok) {
        console.error(`Search API Failed: ${searchRes.status}`);
        return getRandomFallback();
    }

    const searchData = await searchRes.json();
    const rawEvents = Array.isArray(searchData) ? searchData : (searchData.events || []);

    if (rawEvents.length === 0) {
      console.log("\nFound 0 results.");
      console.log("\n#########################################################################\n");
      return getRandomFallback();
    }

    console.log(`\nFound ${rawEvents.length} results...`);

    // 3. HYDRATION
    const topMatches = rawEvents.slice(0, k);
    const marketsData = await Promise.all(
      topMatches.map(async (event: any) => {
        if (!event.id) return null;
        try {
            const url = `https://gamma-api.polymarket.com/events/${event.id}`;
            const res = await fetch(url);
            if (!res.ok) return null;
            return await res.json();
        } catch (e) {
            return null;
        }
      })
    );

    const validMarkets = marketsData.filter(m => m !== null);

    // 4. PREPARE CONTEXT & LOG CARDS
    const contextString = validMarkets.map((m: any) => {
      const market = m.markets?.[0]; 
      if (!market) return "";
      
      const outcomePrices = JSON.parse(market.outcomePrices || "[]");
      const outcomes = JSON.parse(market.outcomes || "[]");
      
      // LOGGING THE CARD
      console.log("\n#-----------------------------------------------------------------#");
      console.log(`|  Market: ${m.title.substring(0, 50)}${m.title.length > 50 ? "..." : ""}`); // Truncate title for clean logs
      
      // Print prices in log
      outcomes.forEach((o: string, i: number) => {
        const price = outcomePrices[i];
        console.log(`|  ${o}: ${formatCents(price)}`);
      });
      console.log("\n#-----------------------------------------------------------------#");

      // Build context string for LLM
      const outcomeString = outcomes.map((o: string, i: number) => {
        return `"${o}": ${outcomePrices[i]}`;
      }).join(", ");

      const status = m.closed ? "(CLOSED)" : "(LIVE)";
      return `Market: "${m.title}" ${status}\nPrices: { ${outcomeString} }`;
    }).filter(s => s !== "").join("\n\n");

    if (!contextString) {
        console.log("No valid market details found.");
        console.log("\n#########################################################################\n");
        return getRandomFallback();
    }

    // 5. LLM: Probability Extraction
    const analysisCompletion = await groq.chat.completions.create({
      messages: [{
        role: "system",
        content: `You are a probability engine. Today is ${today}.
        
        Task:
        1. Select the ONE market that best matches the SUBJECTS of the question.
        2. Extract the probability (0.00 to 1.00) of the "Yes" outcome.
        
        CRITICAL RULES:
        - If the user asks "Will X lose?", and market is "X wins", return (1 - price).
        - If the market is unrelated, return -1.
        - Return ONLY JSON: { "probability": number }`
      }, {
        role: "user",
        content: `User Question: "${userQuestion}"\n\nMarket Data:\n${contextString}`
      }],
      model: "llama-3.1-8b-instant",
      temperature: 0,
      response_format: { type: "json_object" }
    });

    const responseContent = analysisCompletion.choices[0]?.message?.content;
    const parsed = JSON.parse(responseContent || "{}");
    const probability = parseFloat(parsed.probability);

    // 6. Map to Answer
    if (isNaN(probability) || probability === -1) {
      console.log("\nLLM Results: No Match (-1)");
      console.log("#########################################################################\n");
      return getRandomFallback();
    }

    const matchMap = PROBABILITY_MAP.find(m => probability <= m.max);
    const answer = matchMap ? matchMap.answer : "Ask again later";

    console.log(`\nLLM Results: Yes @ ${formatCents(probability)} --> "${answer}"\n`);
    console.log("#########################################################################\n");
    
    return answer;

  } catch (error) {
    console.error("Critical Error:", error);
    console.log("#########################################################################\n");
    return getRandomFallback();
  }
}

function getRandomFallback() {
  return NO_MARKET_ANSWERS[Math.floor(Math.random() * NO_MARKET_ANSWERS.length)];
}