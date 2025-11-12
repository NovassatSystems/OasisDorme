# 📋 Plano de Implementação - Novos Personagens Oasis Dorme

## 🎯 Objetivo
Adicionar 12 novos personagens ao jogo, organizados em 4 fases de complexidade crescente.

---

## 🔧 Melhorias de Sistema (Implementar Primeiro)

### 1. Sistema de Verificação Dinâmica de Ações Noturnas
- **Problema atual**: `getNightActionsStatus()` tem muitos IFs aninhados
- **Solução**: Criar sistema de registro dinâmico de ações obrigatórias
- **Benefício**: Facilita adicionar novos personagens sem modificar lógica central

### 2. Temporizador de Ações Noturnas
- **Funcionalidade**: 1 minuto por ação noturna
- **Comportamento**: Se não agir em 1 minuto, ação é pulada automaticamente
- **UI**: Mostrar contador regressivo para cada jogador ativo

---

## 📦 FASE 1: Personagens Simples (Ações Diretas)

### 1.1 Monge Contemplativo (Time dos Fiéis)
- **Função**: Silenciar um jogador no dia seguinte
- **Mecânica**: 
  - Ação noturna: escolhe jogador para silenciar
  - Durante o dia: jogador silenciado não pode enviar mensagens no chat
  - Efeito dura apenas 1 dia
- **Complexidade**: ⭐ (Baixa)
- **Arquivos a modificar**:
  - `game-logic.js`: Adicionar ação noturna, aplicar silêncio no dia
  - `ui-components.js`: Mostrar indicador de silêncio, desabilitar chat
  - `styles.css`: Estilo para jogador silenciado

### 1.2 Freira Enfermeira (Time dos Fiéis)
- **Função**: Proteger jogador (similar ao Anjo, mas com restrição)
- **Mecânica**:
  - Ação noturna: escolhe jogador para proteger
  - Restrição: não pode proteger a mesma pessoa 2 noites seguidas
  - Não pode se autocurar
- **Complexidade**: ⭐ (Baixa)
- **Arquivos a modificar**:
  - `game-logic.js`: Adicionar ação, verificar restrição de repetição
  - `ui-components.js`: Mostrar histórico de proteções
  - `styles.css`: Estilo específico

### 1.3 Exorcista (Time dos Fiéis)
- **Função**: Morte ativa - leva alguém consigo
- **Mecânica**:
  - Se eliminado à noite: escolhe um pagão para eliminar junto
  - Ação acontece ao amanhecer (antes da fase dia)
  - Estratégia: pagãos evitam eliminá-lo
- **Complexidade**: ⭐⭐ (Baixa-Média)
- **Arquivos a modificar**:
  - `game-logic.js`: Verificar se foi eliminado, permitir escolha de vingança
  - `ui-components.js`: Interface para escolher alvo ao ser eliminado
  - `styles.css`: Estilo específico

**Total Fase 1**: 3 personagens

---

## 📦 FASE 2: Conversões e Transformações

### 2.1 Confessor (Time dos Fiéis)
- **Função**: Forçar verdade uma vez por jogo
- **Mecânica**:
  - Ação diurna: escolhe jogador e faz pergunta
  - Jogador deve responder honestamente (sistema de resposta obrigatória)
  - Pode ser usado apenas 1 vez por partida
- **Complexidade**: ⭐⭐ (Média)
- **Arquivos a modificar**:
  - `game-logic.js`: Sistema de perguntas/respostas, contador de uso
  - `ui-components.js`: Modal de pergunta/resposta
  - `styles.css`: Estilo do modal

### 2.2 Tentador (Time dos Pagãos)
- **Função**: Converter Fiel em Pagão
- **Mecânica**:
  - Ação noturna: escolhe Fiel (exceto Papa) para tentar converter
  - Conversão é permanente
  - Uma vez por jogo
- **Complexidade**: ⭐⭐ (Média)
- **Arquivos a modificar**:
  - `game-logic.js`: Ação de conversão, mudança de time
  - `ui-components.js`: Interface de tentação
  - `styles.css`: Estilo específico

### 2.3 Missionário (Time dos Fiéis)
- **Função**: Tentar converter Pagão em Fiel
- **Mecânica**:
  - Ação noturna: escolhe Pagão para tentar converter
  - 50% de chance de sucesso
  - Se falhar: Pagão descobre identidade do Missionário
- **Complexidade**: ⭐⭐⭐ (Média-Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Sistema de chance, revelação de identidade
  - `ui-components.js`: Interface de missão
  - `styles.css`: Estilo específico

**Total Fase 2**: 3 personagens

---

## 📦 FASE 3: Mudanças de Papel e Estado

### 3.1 Catecúmeno (Time Neutro → Escolhe)
- **Função**: Começa neutro, deve escolher lado até 3º dia
- **Mecânica**:
  - Começa sem time definido
  - Até o 3º dia: deve escolher ser Fiel ou Pagão
  - Se não escolher: é eliminado automaticamente
  - Contador de dias visível
- **Complexidade**: ⭐⭐⭐ (Média-Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Sistema de escolha de time, contador de dias, eliminação automática
  - `ui-components.js`: Interface de escolha, contador visual
  - `styles.css`: Estilo para neutro

### 3.2 Peregrino (Time dos Fiéis)
- **Função**: Trocar papel com outro jogador
- **Mecânica**:
  - Ação noturna: escolhe jogador para trocar papéis
  - Troca é secreta (outros não sabem)
  - Uma vez por jogo
- **Complexidade**: ⭐⭐⭐ (Média-Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Sistema de troca de papéis, preservar metadados
  - `ui-components.js`: Interface de peregrinação
  - `styles.css`: Estilo específico

### 3.3 Seminarista (Time dos Fiéis)
- **Função**: Herda poder do Papa se ele morrer
- **Mecânica**:
  - Papel latente: não tem poder inicial
  - Se Papa morrer: Seminarista vira novo Papa
  - Herda investigações do Papa anterior
- **Complexidade**: ⭐⭐⭐ (Média-Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Verificar morte do Papa, ativar Seminarista, herdar investigações
  - `ui-components.js`: Mostrar transformação, interface de novo Papa
  - `styles.css`: Estilo de transformação

### 3.4 Falso Papa (Time dos Pagãos) - REFATORAÇÃO
- **Função**: Substituir sorteio de Falso Papa
- **Mecânica**:
  - Agora é um papel específico (não mais sorteio)
  - Pode se declarar Papa como qualquer um
  - Outros pagãos sabem que ele é o Falso Papa
- **Complexidade**: ⭐⭐ (Média - refatoração)
- **Arquivos a modificar**:
  - `game-logic.js`: Remover lógica de sorteio, adicionar como papel fixo
  - `ui-components.js`: Mostrar badge para pagãos
  - `styles.css`: Estilo específico

**Total Fase 3**: 4 personagens

---

## 📦 FASE 4: Mecânicas Especiais Complexas

### 4.1 Profeta (Time dos Fiéis)
- **Função**: Profecia com risco
- **Mecânica**:
  - Ação noturna: faz "profecia" sobre papel de um jogador
  - Se acertar: jogador é eliminado
  - Se errar: Profeta morre
  - Uma vez por jogo
- **Complexidade**: ⭐⭐⭐⭐ (Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Sistema de profecia, verificação de acerto/erro, eliminação condicional
  - `ui-components.js`: Interface de profecia, revelação de resultado
  - `styles.css`: Estilo dramático

### 4.2 Herege (Time dos Pagãos)
- **Função**: Aparece como "bom" para investigações
- **Mecânica**:
  - É Pagão, mas aparece como Fiel nas investigações do Papa
  - Outros pagãos sabem que é Herege
  - Estratégia: confundir investigações
- **Complexidade**: ⭐⭐⭐ (Média-Alta)
- **Arquivos a modificar**:
  - `game-logic.js`: Modificar lógica de investigação do Papa
  - `ui-components.js`: Mostrar resultado falso para Papa
  - `styles.css`: Estilo específico

**Total Fase 4**: 2 personagens

---

## 📊 Resumo Geral

| Fase | Personagens | Complexidade | Tempo Estimado |
|------|-------------|--------------|----------------|
| **Fase 1** | 3 | ⭐-⭐⭐ | 2-3 dias |
| **Fase 2** | 3 | ⭐⭐-⭐⭐⭐ | 3-4 dias |
| **Fase 3** | 4 | ⭐⭐⭐ | 4-5 dias |
| **Fase 4** | 2 | ⭐⭐⭐-⭐⭐⭐⭐ | 3-4 dias |
| **TOTAL** | **12** | - | **12-16 dias** |

---

## 🔄 Ordem de Implementação Recomendada

1. **Primeiro**: Melhorias de Sistema (Verificação dinâmica + Temporizador)
2. **Depois**: Fase 1 (personagens simples para validar sistema)
3. **Em seguida**: Fase 2 (conversões)
4. **Depois**: Fase 3 (mudanças de estado)
5. **Por último**: Fase 4 (mecânicas complexas)

---

## 📝 Notas Importantes

- Cada fase deve ser testada completamente antes de avançar
- Sistema de verificação dinâmica facilitará muito as fases seguintes
- Temporizador precisa de UI clara para não confundir jogadores
- Alguns personagens podem precisar de ajustes de balanceamento após testes

---

## 🎮 Distribuição de Papéis Atualizada

Com 12 novos personagens, a distribuição precisará ser revisada:
- **Total de papéis possíveis**: 18 (6 atuais + 12 novos)
- **Necessário**: Sistema de seleção de papéis por configuração de jogo
- **Sugestão**: Host escolhe quais papéis estarão disponíveis na partida

---

**Pronto para começar pela Fase 1?** 🚀

