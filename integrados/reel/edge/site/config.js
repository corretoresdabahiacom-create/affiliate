// Preencha com os dados públicos do seu app web no Firebase
// (Console Firebase > Configurações do projeto > Seus apps > Configuração do SDK) e o endereço do seu Worker.
window.NEXUS = Object.assign({
  firebase: { apiKey: "AIzaSyDfw4hFwdwY5d3dbA0LmlLroYVA38bYPu8", authDomain: "nexusreel-40050.firebaseapp.com", projectId: "nexusreel-40050", appId: "1:900378017663:web:db27354e40c3baa66be44a" },
  api: ""   // vazio = o site e a API estão no mesmo Worker (padrão). Só preencha se hospedar o site em outro lugar.
}, window.NEXUS || {});
