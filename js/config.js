export const firebaseConfig = {
  apiKey: "AIzaSyDZdfFptfrI9dt9CtXuE7coe1ETOVzZfQI",
  authDomain: "nineai-b26c9.firebaseapp.com",
  projectId: "nineai-b26c9",
  storageBucket: "nineai-b26c9.firebasestorage.app",
  messagingSenderId: "1013481150593",
  appId: "1:1013481150593:web:53845d76f0259ea6f31580",
  measurementId: "G-Y38M9BTH1V"
};

export const MODELS = [
  {
    id: "claude-haiku-5-5",
    name: "NineAI Fast",
    description: "Быстрая модель для повседневных задач",
    systemPrompt: "Ты — полезный и дружелюбный ассистент. Отвечай кратко, по делу, на языке пользователя."
  },
  {
    id: "claude-haiku-5-5",
    name: "NineAI Pro",
    description: "Умная модель для сложных задач",
    systemPrompt: "Ты — экспертный ассистент NineAI. Отвечай подробно и структурированно, используй markdown, списки и примеры."
  },
  {
    id: "claude-haiku-5-5",
    name: "NineAI Coder",
    description: "Модель для программирования",
    systemPrompt: "Ты — senior-разработчик. Отвечай кодом с пояснениями, следуй лучшим практикам, указывай на подводные камни."
  }
];

export const API_CONFIG = {
  baseUrl: "https://gateway.hexide.fun/v1",
  apiKey: "sk-hex-53f5928663e56509f6967dfe9750543fc4f84b91"
};
