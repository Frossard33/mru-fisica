# Cinemática em Movimento

Plataforma web didática de Cinemática para aula de Física, com simulações de MRU e MRUV feitas em HTML, CSS e JavaScript puro. O projeto foi preparado para apresentação em sala de aula na UFF em Volta Redonda, RJ, e também funciona em celular, tablet, notebook e projetor.

## Páginas

- `index.html`: página inicial com acesso às simulações.
- `mru.html`: Movimento Retilíneo Uniforme, com carro em velocidade constante.
- `mruv.html`: Movimento Retilíneo Uniformemente Variado, com aceleração positiva, negativa, nula e caso de frenagem antes do alvo.

## Fórmulas

MRU:

```text
v = Δs / Δt
s = s0 + v·t
```

MRUV:

```text
v = v0 + a·t
s = s0 + v0·t + (a·t²)/2
v² = v0² + 2·a·Δs
```

No MRUV, a duração é controlada pela posição alvo B. O sistema resolve a equação da posição e usa a menor raiz positiva fisicamente válida. Quando há frenagem e o carro para antes do ponto B, a simulação para no ponto correto e informa o caso ao usuário.

## Decisões técnicas

- Sem frameworks e sem dependências obrigatórias, para abrir direto no navegador e publicar facilmente no GitHub Pages.
- Gráficos implementados em `<canvas>` próprio, evitando bibliotecas externas e mantendo o projeto leve.
- Funções de física separadas em `physics.js`, sem dependência de DOM, para facilitar testes.
- Estado dos controles sincronizado na URL por query params, permitindo compartilhar cenários sem backend.
- CSS mobile-first, com alvos de toque de pelo menos 44px e layouts dedicados para celular, tablet, desktop e projetor.

## Como executar

Abra `index.html` no navegador.

Também é possível servir a pasta localmente:

```bash
python -m http.server 8765
```

Depois acesse:

```text
http://127.0.0.1:8765
```

## Como publicar no GitHub Pages

1. Envie todos os arquivos para um repositório no GitHub.
2. Acesse `Settings > Pages`.
3. Selecione a branch principal e a pasta raiz.
4. Salve e aguarde o link publicado.

## Testes

Os testes unitários cobrem os cálculos de MRU e MRUV:

```bash
npm test
```

Não há dependências externas. O comando usa apenas Node.js.

## Guia rápido de estilo

- Primária: `#0b74c7`
- Primária escura: `#064f8c`
- Acento positivo: `#16a085`
- Alerta/frenagem: `#d9822b`
- Perigo: `#c0392b`
- Componentes: botões, chips de cenário, controles com slider, cards numerados, badges de status e caixas de fórmula.

## Créditos

Criado por Antônio Carlos / Hudson.
