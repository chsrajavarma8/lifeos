/** True on the hosted site (not localhost). There, AI runs on Gemini because the laptop's Ollama can't be reached. */
export const isHostedSite = () => !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
