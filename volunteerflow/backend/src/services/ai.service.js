/**
 * AI Service — abstracted provider layer for all AI calls.
 * Provider is controlled by AI_PROVIDER env var ('anthropic' | 'openai').
 * All calls are logged to ai_usage_log for cost tracking.
 */
const { pool } = require('../db');

// Cost per 1M tokens (USD)
const TOKEN_COSTS = {
  'claude-haiku-4-5-20251001': { input: 0.80,  output: 4.00  },
  'claude-sonnet-4-6':         { input: 3.00,  output: 15.00 },
  'gpt-4o-mini':               { input: 0.15,  output: 0.60  },
  'gpt-4o':                    { input: 5.00,  output: 15.00 },
  'text-embedding-3-small':    { input: 0.02,  output: 0     },
};

const DEFAULT_CHAT_MODEL = process.env.AI_PROVIDER === 'openai'
  ? 'gpt-4o-mini'
  : 'claude-haiku-4-5-20251001';

class AIService {
  // Timeout for AI API calls (30 seconds)
  static AI_TIMEOUT_MS = 30_000;

  _getAnthropic() {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');
    if (!this._anthropic) {
      const Anthropic = require('@anthropic-ai/sdk');
      this._anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    }
    return this._anthropic;
  }

  _getOpenAI() {
    if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not configured');
    if (!this._openai) {
      const OpenAI = require('openai');
      this._openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
    return this._openai;
  }

  /** Wrap a promise with a timeout to prevent indefinite hangs on AI API calls. */
  _withTimeout(promise, label) {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`AI request timed out after ${AIService.AI_TIMEOUT_MS}ms (${label})`)), AIService.AI_TIMEOUT_MS)
      ),
    ]);
  }

  /**
   * Send a chat completion request.
   * Returns { text, inputTokens, outputTokens }
   */
  async complete({ orgId, userId = null, feature, system, prompt, model, maxTokens = 1024 }) {
    model = model || DEFAULT_CHAT_MODEL;

    let result;
    if (process.env.AI_PROVIDER === 'openai') {
      const openai = this._getOpenAI();
      const resp = await this._withTimeout(
        openai.chat.completions.create({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          max_tokens: maxTokens,
        }),
        `openai/${model}`
      );
      result = {
        text:         resp.choices[0].message.content,
        inputTokens:  resp.usage.prompt_tokens,
        outputTokens: resp.usage.completion_tokens,
      };
    } else {
      const anthropic = this._getAnthropic();
      const msg = await this._withTimeout(
        anthropic.messages.create({
          model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: 'user', content: prompt }],
        }),
        `anthropic/${model}`
      );
      result = {
        text:         msg.content[0].text,
        inputTokens:  msg.usage.input_tokens,
        outputTokens: msg.usage.output_tokens,
      };
    }

    this._logUsage({ orgId, userId, feature, model, inputTokens: result.inputTokens, outputTokens: result.outputTokens });
    return result;
  }

  /**
   * Generate a text embedding vector (1536 dims).
   * Always uses OpenAI text-embedding-3-small regardless of AI_PROVIDER.
   */
  async embed(text) {
    const openai = this._getOpenAI();
    const resp = await this._withTimeout(
      openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: text.slice(0, 8000),
      }),
      'openai/text-embedding-3-small'
    );
    this._logUsage({
      orgId: 'system', userId: null, feature: 'embedding',
      model: 'text-embedding-3-small',
      inputTokens: resp.usage.prompt_tokens, outputTokens: 0,
    });
    return resp.data[0].embedding; // number[]
  }

  _logUsage({ orgId, userId, feature, model, inputTokens, outputTokens }) {
    const costs  = TOKEN_COSTS[model] || { input: 0, output: 0 };
    const costUsd = (inputTokens / 1e6) * costs.input + (outputTokens / 1e6) * costs.output;
    pool.query(
      `INSERT INTO ai_usage_log (org_id,user_id,feature,model,prompt_tokens,completion_tokens,cost_usd)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [orgId, userId, feature, model, inputTokens, outputTokens, costUsd],
    ).catch(() => {});
  }

  /** Monthly usage count for a feature — used for rate limiting */
  async monthlyUsage(orgId, feature) {
    const { rows } = await pool.query(
      `SELECT COUNT(*) AS cnt FROM ai_usage_log
       WHERE org_id=$1 AND feature=$2
         AND created_at > date_trunc('month', NOW())`,
      [orgId, feature],
    );
    return parseInt(rows[0].cnt, 10);
  }
}

module.exports = new AIService();
