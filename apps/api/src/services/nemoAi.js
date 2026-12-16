import { formatUSD, sumCents, toCents, toDollars } from '../utils/money.js';
import { monthsUntil } from '../utils/period.js';

const share = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const spentCategories = (snapshot) =>
  snapshot.categories.filter((row) => row.spentCents > 0).sort((a, b) => b.spentCents - a.spentCents);

const CATEGORY_KEYWORDS = {
  Housing: /\b(rent|housing|mortgage|landlord|apartment)\b/i,
  Groceries: /\b(grocer(y|ies)|supermarket|food shop)\b/i,
  Transportation: /\b(transport(ation)?|gas|fuel|commut(e|ing)|uber|lyft|transit|parking)\b/i,
  Utilities: /\b(utilit(y|ies)|electric(ity)?|water bill|internet|power bill)\b/i,
  Shopping: /\b(shopping|retail|clothes|clothing)\b/i,
  Entertainment: /\b(entertainment|dining out|restaurants?|nights out)\b/i,
  Healthcare: /\b(health(care)?|medical|pharmacy|doctor|dental)\b/i,
};

function findCategory(snapshot, question) {
  const name = Object.keys(CATEGORY_KEYWORDS).find((category) => CATEGORY_KEYWORDS[category].test(question));
  return name ? (snapshot.categories.find((row) => row.category === name) ?? null) : null;
}

function extractAmount(question) {
  const cleaned = String(question).replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const match =
    cleaned.match(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/) ??
    cleaned.match(/\b(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/);
  return match ? toCents(match[1]) : null;
}

function balanceAnswer(snapshot) {
  const { availableCents, income, expense, debtMonthlyCents } = snapshot;
  const parts = [
    `${formatUSD(income.totalCents)} income`,
    `${formatUSD(expense.totalCents)} spending`,
  ];
  if (debtMonthlyCents > 0) parts.push(`${formatUSD(debtMonthlyCents)} of debt payments`);
  const position =
    availableCents >= 0
      ? `You have ${formatUSD(availableCents)} left this month`
      : `You are ${formatUSD(Math.abs(availableCents))} short this month`;
  return {
    text: `${position}. That is ${parts.join(' minus ')}. ${snapshot.expense.basis === 'estimate' ? 'Your spending figure is the estimate you entered during onboarding, so add transactions to sharpen it.' : ''}`.trim(),
    numbers: { available: toDollars(availableCents), income: toDollars(income.totalCents), expenses: toDollars(expense.totalCents) },
  };
}

function affordabilityAnswer(snapshot, question) {
  const amount = extractAmount(question);
  const available = snapshot.availableCents;
  if (amount === null) {
    return {
      text: `I can run that math. You have ${formatUSD(available)} left this month. Tell me the price, for example "can I afford $500?", and I will check it against your real numbers.`,
      numbers: { available: toDollars(available) },
    };
  }
  const after = available - amount;
  const tight = after >= 0 && after < snapshot.income.totalCents * 0.15;
  const verdict = after < 0 ? 'Not comfortably this month.' : tight ? 'Yes, but it is tight.' : 'Yes.';
  const tail =
    after < 0
      ? `That is ${formatUSD(Math.abs(after))} more than you have left, so it would need to come out of your ${formatUSD(snapshot.savingsCents)} savings or wait.`
      : `Your ${formatUSD(snapshot.savingsCents)} savings stays untouched.`;
  return {
    text: `${verdict} A ${formatUSD(amount)} purchase against the ${formatUSD(available)} you have left this month leaves ${formatUSD(after)}. ${tail}`,
    numbers: { available: toDollars(available), amount: toDollars(amount), after: toDollars(after) },
  };
}

function spendingAnswer(snapshot, question) {
  const category = findCategory(snapshot, question);
  if (category && category.spentCents > 0) {
    const budget = category.limitCents
      ? ` That is ${category.percent}% of your ${formatUSD(category.limitCents)} ${category.category} budget${category.status === 'over_budget' ? `, which is ${formatUSD(category.spentCents - category.limitCents)} over` : ''}.`
      : '';
    return {
      text: `You have spent ${formatUSD(category.spentCents)} on ${category.category} this month, which is ${share(category.spentCents, snapshot.expense.totalCents)}% of your ${formatUSD(snapshot.expense.totalCents)} spending.${budget}`,
      numbers: {
        category: category.category,
        spent: toDollars(category.spentCents),
        limit: toDollars(category.limitCents),
      },
    };
  }
  const top = spentCategories(snapshot).slice(0, 3);
  if (!top.length) {
    return {
      text: 'I do not see any spending logged this month yet. Add an expense on the Money tab or upload a statement and I will break it down by category.',
      numbers: { expenses: toDollars(snapshot.expense.totalCents) },
    };
  }
  const lines = top.map(
    (row) =>
      `${row.category} at ${formatUSD(row.spentCents)} (${share(row.spentCents, snapshot.expense.totalCents)}%)`,
  );
  const over = top.find((row) => row.status === 'over_budget');
  return {
    text: `You have spent ${formatUSD(snapshot.expense.totalCents)} this month. Your top categories are ${lines.join(', ')}.${over ? ` ${over.category} is ${formatUSD(over.spentCents - over.limitCents)} over its ${formatUSD(over.limitCents)} budget.` : ''}`,
    numbers: {
      expenses: toDollars(snapshot.expense.totalCents),
      top: Object.fromEntries(top.map((row) => [row.category, toDollars(row.spentCents)])),
    },
  };
}

function subscriptionsAnswer(snapshot) {
  const { subscriptions } = snapshot;
  if (!subscriptions.count) {
    return {
      text: 'I do not see any subscription charges this month. If you pay for services that bill less often, record them on the Money tab and I will include them next time.',
      numbers: { subscriptions: 0 },
    };
  }
  const items = subscriptions.items
    .slice(0, 6)
    .map((item) => `${item.description} ${formatUSD(Math.round(item.amount * 100))}`);
  return {
    text: `You are spending ${formatUSD(subscriptions.totalCents)} a month across ${subscriptions.count} subscription${subscriptions.count === 1 ? '' : 's'}: ${items.join(', ')}. That is ${formatUSD(subscriptions.totalCents * 12)} a year.`,
    numbers: { subscriptions: toDollars(subscriptions.totalCents), annual: toDollars(subscriptions.totalCents * 12) },
  };
}

function budgetAnswer(snapshot, question) {
  const category = findCategory(snapshot, question);
  if (category && category.limitCents) {
    const remaining = category.limitCents - category.spentCents;
    const text =
      remaining >= 0
        ? `Your ${category.category} budget is ${formatUSD(category.limitCents)} and you have spent ${formatUSD(category.spentCents)}, which is ${category.percent}% used and leaves ${formatUSD(remaining)}.`
        : `You are ${formatUSD(-remaining)} over your ${formatUSD(category.limitCents)} ${category.category} budget, with ${formatUSD(category.spentCents)} spent.`;
    return {
      text,
      numbers: {
        category: category.category,
        spent: toDollars(category.spentCents),
        limit: toDollars(category.limitCents),
        remaining: toDollars(remaining),
      },
    };
  }
  const over = snapshot.categories.filter((row) => row.status === 'over_budget');
  const near = snapshot.categories.filter((row) => row.status === 'near_limit');
  if (!snapshot.budget.limitCents) {
    return {
      text: `You have not set an overall budget yet. This month you have spent ${formatUSD(snapshot.expense.totalCents)}. Set a monthly limit on the Money tab and I will track it for you.`,
      numbers: { expenses: toDollars(snapshot.expense.totalCents) },
    };
  }
  if (over.length) {
    return {
      text: `${over.map((row) => `${row.category} is ${formatUSD(row.spentCents - row.limitCents)} over its ${formatUSD(row.limitCents)} limit`).join(', ')}. Overall you have used ${formatUSD(snapshot.budget.spentCents)} of ${formatUSD(snapshot.budget.limitCents)} (${snapshot.budget.percent}%).`,
      numbers: { spent: toDollars(snapshot.budget.spentCents), limit: toDollars(snapshot.budget.limitCents) },
    };
  }
  if (near.length) {
    return {
      text: `Nothing is over budget. ${near.map((row) => `${row.category} is at ${row.percent}% of ${formatUSD(row.limitCents)}`).join(', ')}. Overall you have used ${formatUSD(snapshot.budget.spentCents)} of ${formatUSD(snapshot.budget.limitCents)} (${snapshot.budget.percent}%).`,
      numbers: { spent: toDollars(snapshot.budget.spentCents), limit: toDollars(snapshot.budget.limitCents) },
    };
  }
  return {
    text: `Every category is inside its budget. Overall you have used ${formatUSD(snapshot.budget.spentCents)} of ${formatUSD(snapshot.budget.limitCents)}, which is ${snapshot.budget.percent}%.`,
    numbers: { spent: toDollars(snapshot.budget.spentCents), limit: toDollars(snapshot.budget.limitCents) },
  };
}

function goalsAnswer(snapshot) {
  if (!snapshot.goals.length) {
    return {
      text: `You have ${formatUSD(snapshot.savingsCents)} saved and no goals set. Add one on the Goals tab with a target and date, and I will tell you the monthly amount it needs.`,
      numbers: { savings: toDollars(snapshot.savingsCents) },
    };
  }
  const lines = snapshot.goals.slice(0, 3).map((goal) => {
    const months = monthsUntil(goal.deadline);
    const remaining = goal.target_amount - goal.current_amount;
    const need = months > 0 ? Math.ceil(remaining / months) : remaining;
    return `${goal.title} is ${share(goal.current_amount, goal.target_amount)}% funded at ${formatUSD(goal.current_amount)} of ${formatUSD(goal.target_amount)}${remaining > 0 ? `, which needs ${formatUSD(need)} a month` : ' and fully funded'}`;
  });
  return {
    text: `You have ${formatUSD(snapshot.savingsCents)} saved across ${snapshot.goals.length} goals. ${lines.join('. ')}.`,
    numbers: { savings: toDollars(snapshot.savingsCents), goals: snapshot.goals.length },
  };
}

function debtAnswer(snapshot) {
  if (!snapshot.debtCents) {
    return {
      text: 'You have no debt recorded. If you add a balance in Settings, I can include the payoff timeline in your plan.',
      numbers: { debt: 0 },
    };
  }
  const months = snapshot.debtMonthlyCents > 0 ? Math.ceil(snapshot.debtCents / snapshot.debtMonthlyCents) : null;
  return {
    text: `You owe ${formatUSD(snapshot.debtCents)} and pay ${formatUSD(snapshot.debtMonthlyCents)} a month${months ? `, which clears in about ${months} months at this pace` : ''}. That payment is ${share(snapshot.debtMonthlyCents, snapshot.income.totalCents)}% of your ${formatUSD(snapshot.income.totalCents)} monthly income.`,
    numbers: { debt: toDollars(snapshot.debtCents), monthly: toDollars(snapshot.debtMonthlyCents), months },
  };
}

function incomeAnswer(snapshot) {
  const { income } = snapshot;
  if (!income.totalCents) {
    return {
      text: 'I do not have your income yet. Add it on the Money tab, or finish the income step in onboarding, and I will factor it into every answer.',
      numbers: { income: 0 },
    };
  }
  return {
    text: `Your income this month is ${formatUSD(income.totalCents)}: ${formatUSD(income.actualCents)} recorded from transactions and ${formatUSD(income.estimateCents)} estimated from recurring income.`,
    numbers: {
      total: toDollars(income.totalCents),
      actual: toDollars(income.actualCents),
      estimate: toDollars(income.estimateCents),
    },
  };
}

function summaryAnswer(snapshot) {
  const top = spentCategories(snapshot)[0];
  const sentences = [
    `This month you have ${formatUSD(snapshot.income.totalCents)} of income, ${formatUSD(snapshot.expense.totalCents)} of spending and ${formatUSD(snapshot.availableCents)} left after ${formatUSD(snapshot.debtMonthlyCents)} of debt payments.`,
  ];
  if (top) sentences.push(`Your biggest category is ${top.category} at ${formatUSD(top.spentCents)}.`);
  if (snapshot.budget.limitCents) {
    sentences.push(`You have used ${snapshot.budget.percent}% of your ${formatUSD(snapshot.budget.limitCents)} monthly budget.`);
  }
  return {
    text: sentences.join(' '),
    numbers: {
      income: toDollars(snapshot.income.totalCents),
      expenses: toDollars(snapshot.expense.totalCents),
      available: toDollars(snapshot.availableCents),
      budgetPercent: snapshot.budget.percent,
    },
  };
}

const INTENTS = [
  { id: 'affordability', pattern: /\b(can i afford|afford|should i buy|is it worth buying)\b/i, answer: affordabilityAnswer },
  { id: 'subscriptions', pattern: /subscription|recurring|netflix|spotify|membership/i, answer: subscriptionsAnswer },
  { id: 'budget', pattern: /budget|over ?spent|over ?budget|limit/i, answer: budgetAnswer },
  { id: 'savings', pattern: /\bsav(e|ings|ed)\b|\bgoal\b|emergency fund|down payment/i, answer: goalsAnswer },
  { id: 'debt', pattern: /\bdebt\b|loan|credit card|repay|\bowe\b/i, answer: debtAnswer },
  { id: 'income', pattern: /\bincome\b|salary|earn|paycheck|pay day|paid/i, answer: incomeAnswer },
  { id: 'spending', pattern: /\bspen[dt]\b|spending|most|biggest|category|breakdown|where.*(money|going)/i, answer: spendingAnswer },
  { id: 'balance', pattern: /\bleft\b|balance|surplus|shortfall|available|how much.*\b(have|left)\b/i, answer: balanceAnswer },
  { id: 'summary', pattern: /summary|overview|how am i|financ|status|total/i, answer: summaryAnswer },
];

export function answerLocally(snapshot, question) {
  const intent = INTENTS.find((candidate) => candidate.pattern.test(question)) ?? { id: 'summary', answer: summaryAnswer };
  const { text, numbers } = intent.answer(snapshot, question);
  return {
    intent: intent.id,
    text,
    numbers,
    source: 'deterministic',
    suggestions: ['Where is my money going?', 'Can I afford $500?', 'Am I over budget anywhere?'],
  };
}

const SYSTEM_PROMPT = [
  'You are Nemo, a warm and precise personal finance companion.',
  'You may only use numbers that appear in the financial context provided.',
  'Never invent, round away, or extrapolate a figure that is not in the context.',
  'If a figure is missing, say what the user needs to add instead of guessing.',
  'Answer in at most 3 short sentences, plain text, no markdown and no emoji.',
].join(' ');

async function askModel({ snapshot, question, history, context }) {
  const endpoint = `${(process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${process.env.AI_API_KEY || process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'system', content: `Financial context (USD): ${JSON.stringify(context)}` },
        ...history.slice(-6).map((message) => ({ role: message.role, content: message.content })),
        { role: 'user', content: question },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`model responded ${response.status}`);
  const payload = await response.json();
  const text = payload?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('model returned an empty reply');
  return text;
}

export function buildContext(snapshot) {
  return {
    period: snapshot.period.label,
    income: {
      actual: toDollars(snapshot.income.actualCents),
      estimate: toDollars(snapshot.income.estimateCents),
      total: toDollars(snapshot.income.totalCents),
    },
    expenses: {
      actual: toDollars(snapshot.expense.actualCents),
      estimate: toDollars(snapshot.expense.estimateCents),
      total: toDollars(snapshot.expense.totalCents),
    },
    availableThisMonth: toDollars(snapshot.availableCents),
    savings: toDollars(snapshot.savingsCents),
    debt: {
      outstanding: toDollars(snapshot.debtCents),
      monthlyRepayment: toDollars(snapshot.debtMonthlyCents),
    },
    budget: {
      limit: toDollars(snapshot.budget.limitCents),
      spent: toDollars(snapshot.budget.spentCents),
      percentUsed: snapshot.budget.percent,
    },
    categories: snapshot.categories.map((row) => ({
      category: row.category,
      spent: toDollars(row.spentCents),
      limit: toDollars(row.limitCents),
      status: row.status,
    })),
    goals: snapshot.goals.map((goal) => ({
      title: goal.title,
      saved: toDollars(goal.current_amount),
      target: toDollars(goal.target_amount),
      deadline: goal.deadline,
    })),
    transactions: snapshot.transactions.slice(0, 20).map((row) => ({
      date: row.date,
      description: row.description,
      category: row.category,
      type: row.type,
      amount: toDollars(row.amount),
    })),
    recentExpenseTotal: toDollars(sumCents(snapshot.expenses)),
  };
}

const DOLLAR_AMOUNT = /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\$\s?\d+(?:\.\d{1,2})?/g;

function allowedAmounts(context) {
  const exact = new Set();
  const rounded = new Set();
  const walk = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const cents = Math.round(value * 100);
      exact.add(cents);
      rounded.add(Math.round(cents / 100));
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(context);
  return { exact, rounded };
}

function isGrounded(text, allowed) {
  return (text.match(DOLLAR_AMOUNT) ?? []).every((raw) => {
    const cents = toCents(raw.replace(/\$|\s/g, ''));
    return cents !== null && (allowed.exact.has(cents) || allowed.rounded.has(Math.round(cents / 100)));
  });
}

export async function generateReply({ snapshot, question, history = [] }) {
  const local = answerLocally(snapshot, question);
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return { ...local, grounded: true };

  try {
    const context = buildContext(snapshot);
    const text = await askModel({ snapshot, question, history, context });
    if (!isGrounded(text, allowedAmounts(context))) {
      return { ...local, grounded: true, modelFallback: true, fallback: local.text };
    }
    return { ...local, text, source: 'llm', grounded: true, fallback: local.text };
  } catch {
    return { ...local, grounded: true, modelFallback: true };
  }
}
