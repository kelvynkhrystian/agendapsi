// Evita que a disponibilidade do Google Fonts determine o resultado dos fluxos locais.
module.exports = new Proxy({}, {
  get: () => '@font-face { font-family: "Teste"; src: local("Arial"); }',
});
