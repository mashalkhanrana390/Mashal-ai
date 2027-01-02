# Mashal AI API Configuration

## AI provider

Open **Settings → AI Providers** and enter:

- **Custom API endpoint**: the provider's OpenAI-compatible `/v1` base URL.
- **API key**: the provider secret.

Mashal AI sends requests to `<base URL>/chat/completions`.

Examples:

| Provider | Base URL |
| --- | --- |
| OpenRouter | `https://openrouter.ai/api/v1` |
| OpenAI | `https://api.openai.com/v1` |
| Ollama | `http://localhost:11434/v1` |

Use **Test connection** to verify the endpoint and retrieve model IDs where the provider supports `/models`.

## Model settings

Open **Settings → Model Management**:

- Enter the exact model ID.
- Adjust temperature from 0 to 2.
- The active model is shown in the chat header.

Custom providers must support chat completion streaming. Providers that do not stream can still be used through a compatible proxy.

## Web research

Web research requires a Tavily API key. Enter it in **Settings → AI Providers**.

The server calls Tavily and returns a concise answer plus source links. The UI distinguishes source links from the generated explanation.

## Environment variables

The local server also accepts:

- `API_KEY`
- `BASE_URL`
- `TAVILY_API_KEY`
- `PORT`

Environment keys are fallback values. The Settings UI writes provider configuration to the local server configuration.

## Security

Never put API keys in `src/App.jsx`, public files, README examples, or Git commits. The frontend never receives the saved key. The desktop app uses Windows safeStorage when available.
