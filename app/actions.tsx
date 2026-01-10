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

function formatCents(price: number): string {
  if (price === undefined || price === null) return "?c";
  return `${Math.round(price * 100)}c`;
}

async function isYesNoQuestion(question: string): Promise<boolean> {
  const lowerQ = question.toLowerCase().trim();
  if (!lowerQ.includes('?')) return false;
  
  try {
    const validation = await groq.chat.completions.create({
      messages: [{
        role: "system",
        content: `You are a question classifier. Determine if a question can be answered with YES or NO.

Examples:
- "Will ETH go up?" → YES (can answer yes/no)
- "Does she love me?" → YES (can answer yes/no)
- "Is Bitcoin above $90k?" → YES (can answer yes/no)
- "Will bitcoin go up or down?" → NO (asking for choice, not yes/no)
- "What will the price be?" → NO (asking for specific value)
- "Which coin is better?" → NO (asking for comparison)

Return ONLY "yes" or "no".`
      }, {
        role: "user",
        content: question
      }],
      model: "llama-3.1-8b-instant",
      temperature: 0,
      max_tokens: 10
    });
    
    const response = validation.choices[0]?.message?.content?.toLowerCase().trim() || "";
    return response.includes("yes");
  } catch (error) {
    console.error("Error validating question:", error);
    // Fallback to regex if LLM fails
    const yesNoPatterns = [
      /^will\s+/,
      /^is\s+/,
      /^are\s+/,
      /^can\s+/,
      /^could\s+/,
      /^should\s+/,
      /^would\s+/,
      /^does\s+/,
      /^do\s+/,
      /^did\s+/,
      /^has\s+/,
      /^have\s+/,
      /^was\s+/,
      /^were\s+/,
    ];
    return yesNoPatterns.some(pattern => pattern.test(lowerQ));
  }
}

function getRandomAnswer() {
  const ALL_ANSWERS = [
    // Positive
    "It is certain.",
    "It is decidedly so.",
    "Without a doubt.",
    "Yes, definitely.",
    "As I see it, yes.",
    "Most likely.",
    "Outlook good.",
    "Yes.",
    "Signs point to yes!",
    // Uncertain
    "Reply hazy, try again.",
    "Ask again later.",
    "Cannot predict now.",
    "Concentrate and ask again.",
    "Some things are better left unsaid...",
    // Negative
    "No.",
    "Don't count on it...",
    "My reply is no.",
    "My sources say no.",
    "Outlook not so good...",
    "Very doubtful."
  ];
  return ALL_ANSWERS[Math.floor(Math.random() * ALL_ANSWERS.length)];
}

interface ExtractedKeywords {
  entities: string[];
  directions: string[];
  temporal: string[];
}

function extractKeywords(question: string): ExtractedKeywords {
  const lowerQ = question.toLowerCase();
  
  const stopWords = new Set([
    'will', 'does', 'is', 'are', 'can', 'could', 'should', 'would', 
    'do', 'did', 'has', 'have', 'was', 'were', 'the', 'a', 'an', 'in', 'on', 'at', 'to', 'by'
  ]);
  
  const directionWords = ['up', 'down', 'rise', 'fall', 'increase', 'decrease', 'win', 'lose', 'above', 'below', 'higher', 'lower'];
  const directions = directionWords.filter(word => lowerQ.includes(word));
  
  const temporalWords = ['today', 'tomorrow', 'january', 'february', 'march', 'april', 'may', 'june', 
                         'july', 'august', 'september', 'october', 'november', 'december',
                         '2024', '2025', '2026', '2027', 'week', 'month', 'year'];
  const temporal = temporalWords.filter(word => lowerQ.includes(word));
  
  const words = question
    .replace(/[?.,!;]/g, '')
    .split(/\s+/)
    .filter(word => {
      const lower = word.toLowerCase();
      return word.length > 2 && 
             !stopWords.has(lower) && 
             !directionWords.includes(lower) &&
             !temporalWords.includes(lower);
    });
  
  return {
    entities: words.slice(0, 3),
    directions,
    temporal
  };
}

function calculateRelevanceScore(marketTitle: string, marketDesc: string, keywords: ExtractedKeywords): number {
  const titleLower = marketTitle.toLowerCase();
  const descLower = (marketDesc || '').toLowerCase();
  let score = 0;
  
  keywords.entities.forEach(entity => {
    const entityLower = entity.toLowerCase();
    const wordBoundaryRegex = new RegExp(`\\b${entityLower}\\b`, 'i');
    
    if (wordBoundaryRegex.test(titleLower)) score += 100;
    if (wordBoundaryRegex.test(descLower)) score += 50;
    
    const variations: Record<string, string[]> = {
      'eth': ['ethereum'],
      'btc': ['bitcoin'],
      'sol': ['solana'],
      'ada': ['cardano'],
    };
    
    if (variations[entityLower]) {
      variations[entityLower].forEach(variant => {
        const variantRegex = new RegExp(`\\b${variant}\\b`, 'i');
        if (variantRegex.test(titleLower)) score += 90;
        if (variantRegex.test(descLower)) score += 40;
      });
    }
  });
  
  keywords.directions.forEach(dir => {
    if (titleLower.includes(dir)) score += 30;
    if (dir === 'up' && titleLower.includes('↑')) score += 30;
    if (dir === 'down' && titleLower.includes('↓')) score += 30;
  });
  
  keywords.temporal.forEach(temp => {
    if (titleLower.includes(temp)) score += 20;
  });
  
  return score;
}

function isPredictionQuestion(keywords: ExtractedKeywords): boolean {
  // Check if any entity is a known prediction market topic
  const predictionKeywords = [
    'eth', 'ethereum', 'btc', 'bitcoin', 'crypto', 'sol', 'solana',
    'trump', 'biden', 'election', 'president', 'politics',
    'nfl', 'nba', 'sports', 'game', 'super', 'bowl',
    'stock', 'market', 'price', 'dow', 'sp500',
    'ai', 'chatgpt', 'openai', 'artificial', 'intelligence'
  ];
  
  return keywords.entities.some(entity => 
    predictionKeywords.includes(entity.toLowerCase())
  );
}

export async function askPolymarket(userQuestion: string, k: number = 3): Promise<string> {
  console.log("\n#########################################################################");
  console.log(`Query: "${userQuestion}"`);

  if (!(await isYesNoQuestion(userQuestion))) {
    console.log("Not a yes/no question. Rejecting.");
    console.log("#########################################################################\n");
    return "Ask a 'Yes' or 'No' question";
  }

  try {
    const today = new Date().toLocaleDateString("en-US", { 
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' 
    });
    console.log(`Date Context: ${today}`);

    // 1. Extract keywords
    const keywords = extractKeywords(userQuestion);
    console.log(`Extracted Keywords:`, JSON.stringify(keywords, null, 2));
    
    // 2. Check if this is a prediction question or personal question
    if (!isPredictionQuestion(keywords)) {
      console.log("Personal question detected - returning random answer");
      console.log("#########################################################################\n");
      return getRandomAnswer();
    }

    // 3. It's a prediction question - search markets
    const searchQuery = keywords.entities.join(' ');
    if (!searchQuery) {
      console.log("Could not extract meaningful keywords");
      console.log("#########################################################################\n");
      return getRandomAnswer();
    }

    const eventsUrl = `https://gamma-api.polymarket.com/events?closed=false&active=true&limit=100&order=volume24hr&ascending=false`;
    console.log(`Fetching active markets...`);
    
    const eventsRes = await fetch(eventsUrl);
    const eventsData = await eventsRes.json();
    const allActiveEvents = Array.isArray(eventsData) ? eventsData : (eventsData.events || []);
    
    // 4. Score and rank markets
    const scoredMarkets = allActiveEvents
      .map((event: any) => ({
        event,
        score: calculateRelevanceScore(event.title || '', event.description || '', keywords)
      }))
      .filter((item: any) => item.score > 50)
      .sort((a: any, b: any) => b.score - a.score);
    
    console.log(`Scored ${scoredMarkets.length} relevant markets (threshold: 50+)`);
    
    if (scoredMarkets.length === 0) {
      console.log("No relevant markets found - returning random answer");
      console.log("#########################################################################\n");
      return getRandomAnswer();
    }

    // 5. Hydrate top candidates
    const topCandidates = scoredMarkets.slice(0, k).map((item: any) => item.event);
    console.log(`Hydrating top ${topCandidates.length} candidates...`);

    const marketsData = await Promise.all(
      topCandidates.map(async (event: any) => {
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

    // 6. Prepare context
    const contextString = validMarkets.map((m: any, index: number) => {
      const market = m.markets?.[0]; 
      if (!market) return "";
      
      const status = m.closed ? "(CLOSED)" : "(LIVE)";
      const volume = `$${Math.round(parseFloat(m.volume || "0")).toLocaleString()}`;
      const marketID = `[${(index + 1).toString().padStart(2, '0')}]`;
      const marketUrl = `https://polymarket.com/event/${m.slug}`;

      console.log("\n#-----------------------------------------------------------------#");
      console.log(`|  ${marketID}`);
      console.log(`|  Market: ${m.title}`); 
      console.log(`|  Vol: ${volume} | Status: ${status}`);
      console.log(`|  Link: ${marketUrl}`);
      
      let internalContext = "";

      if ((m.markets || []).length > 1) {
        internalContext = (m.markets || []).map((subMarket: any) => {
            const op = JSON.parse(subMarket.outcomePrices || "[]");
            const optionName = subMarket.groupItemTitle || subMarket.question; 
            const yesPrice = op[0]; 
            console.log(`|  Option: "${optionName}" -> YES: ${formatCents(yesPrice)}`);
            return `Option: "${optionName}" | YES Price: ${yesPrice}`; 
        }).join("\n");
      } else {
        const outcomePrices = JSON.parse(market.outcomePrices || "[]");
        const outcomes = JSON.parse(market.outcomes || "[]");
        internalContext = outcomes.map((o: string, i: number) => {
            const price = outcomePrices[i];
            console.log(`|  "${o}" -> ${formatCents(price)}`);
            return `"${o}": ${price}`;
        }).join(", ");
      }
      console.log("#-----------------------------------------------------------------#");

      return `ID: ${marketID}\nMarket: "${m.title}" ${status} (Vol: ${volume})\nLink: ${marketUrl}\nData:\n${internalContext}`;
    }).filter(s => s !== "").join("\n\n");

    if (!contextString) {
      console.log("No valid market data - returning random answer");
      console.log("#########################################################################\n");
      return getRandomAnswer();
    }

    // 7. LLM Analysis
    const analysisCompletion = await groq.chat.completions.create({
      messages: [{
        role: "system",
        content: `You are a prediction market analyst. Today is ${today}.
        
        Task: Determine the probability that answers the user's yes/no question.
        
        CRITICAL RULES:
        - For simple YES/NO markets: use the YES price directly
        - For multi-option markets (price ranges):
          * "Will X go up?" = sum probabilities of options ABOVE current price
          * "Will X go down?" = sum probabilities of options BELOW current price
          * Look for ↑ (up) and ↓ (down) symbols in option names
        - If asking about a specific threshold (e.g., "Will ETH hit $3,000?"), look for that exact price level
        - Return probability as a decimal 0.00-1.00
        - If no market matches, return -1
        
        Context: User asked about: ${JSON.stringify(keywords)}
        
        Return ONLY JSON: { "probability": number, "marketIndex": string, "reasoning": string }`
      }, {
        role: "user",
        content: `User Question: "${userQuestion}"\n\nAvailable Markets:\n${contextString}`
      }],
      model: "llama-3.1-8b-instant",
      temperature: 0,
      response_format: { type: "json_object" }
    });

    const responseContent = analysisCompletion.choices[0]?.message?.content;
    const parsed = JSON.parse(responseContent || "{}");
    const probability = parseFloat(parsed.probability);
    const marketIndex = parsed.marketIndex || "[??]";
    const reasoning = parsed.reasoning || "";

    console.log(`\nLLM Analysis:`);
    console.log(`  Market: ${marketIndex}`);
    console.log(`  Reasoning: ${reasoning}`);

    if (isNaN(probability) || probability === -1) {
      console.log(`  Result: No good match (-1)`);
      console.log("#########################################################################\n");
      return getRandomAnswer();
    }

    const matchMap = PROBABILITY_MAP.find(m => probability <= m.max);
    const answer = matchMap ? matchMap.answer : "Ask again later";

    console.log(`  Probability: ${Math.round(probability * 100)}%`);
    console.log(`  Answer: "${answer}"`);
    console.log("#########################################################################\n");
    
    return answer;

  } catch (error) {
    console.error("Critical Error:", error);
    return getRandomAnswer();
  }
}