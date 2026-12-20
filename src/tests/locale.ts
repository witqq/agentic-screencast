// Тесты сверяют тексты сообщений по-английски. Язык сообщений без явного выбора берётся из
// LANG терминала, поэтому набор задаёт его сам: иначе под русской локалью падают проверки
// текста, а не поведения. Тест, которому нужен другой язык, передаёт его своему процессу.
process.env.AGENTIC_SCREENCAST_LANG ??= "en";

// Local starter preferences may select a paid voice. Keep product fixtures independent of them.
process.env.AGENTIC_SCREENCAST_NO_DEFAULTS = "1";
