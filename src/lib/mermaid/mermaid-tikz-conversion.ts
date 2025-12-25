/**
 * Mermaid to TikZ Conversion
 */

/**
 * Convert Mermaid flowchart to TikZ LaTeX code
 * This allows diagrams to be rendered natively in LaTeX without external images
 */
export function mermaidToTikz(mermaidCode: string): string {
  const lines = mermaidCode.trim().split('\n');
  const nodes = new Map<string, { label: string; shape: string }>();
  const edges: Array<{
    from: string;
    to: string;
    label?: string;
    style: string;
  }>[] = [];
  const edgesArray: Array<{
    from: string;
    to: string;
    label?: string;
    style: string;
  }> = [];

  // Parse Mermaid syntax
  for (const line of lines) {
    const trimmed = line.trim();

    // Skip graph type declarations
    if (trimmed.match(/^(graph|flowchart)\s+(TD|TB|LR|RL|BT)/i)) continue;

    // Parse node definitions: A[Text] or A(Text) or A{Text} or A((Text))
    const nodeMatch = trimmed.match(
      /^(\w+)\s*(\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\}|\(\(([^)]+)\)\))?$/
    );
    if (nodeMatch && !trimmed.includes('-->') && !trimmed.includes('---')) {
      const id = nodeMatch[1];
      const label =
        nodeMatch[3] || nodeMatch[4] || nodeMatch[5] || nodeMatch[6] || id;
      let shape = 'rectangle';
      if (nodeMatch[0].includes('(') && !nodeMatch[0].includes('(('))
        shape = 'rectangle, rounded corners';
      if (nodeMatch[0].includes('{')) shape = 'diamond';
      if (nodeMatch[0].includes('((')) shape = 'circle';
      nodes.set(id, { label, shape });
    }

    // Parse edges: A --> B or A -->|text| B or A --- B
    const edgeMatch = trimmed.match(
      /(\w+)\s*(-->|---|\|([^|]+)\|-->|-->\|([^|]+)\|)\s*(\w+)(\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?/
    );
    if (edgeMatch) {
      const from = edgeMatch[1];
      const to = edgeMatch[5];
      const edgeLabel = edgeMatch[3] || edgeMatch[4];
      const arrow = edgeMatch[2].includes('-->') ? '->' : '-';

      edgesArray.push({ from, to, label: edgeLabel, style: arrow });

      // Add nodes if not already defined
      if (!nodes.has(from))
        nodes.set(from, { label: from, shape: 'rectangle' });
      if (!nodes.has(to)) {
        const toLabel = edgeMatch[7] || edgeMatch[8] || edgeMatch[9] || to;
        let toShape = 'rectangle';
        if (edgeMatch[6]?.includes('(')) toShape = 'rectangle, rounded corners';
        if (edgeMatch[6]?.includes('{')) toShape = 'diamond';
        nodes.set(to, { label: toLabel, shape: toShape });
      }
    }
  }

  // Generate TikZ code
  const nodePositions = new Map<string, { x: number; y: number }>();
  let y = 0;
  let x = 0;

  // Simple layout algorithm
  const processed = new Set<string>();
  const queue = [edgesArray[0]?.from || Array.from(nodes.keys())[0]];

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    if (processed.has(nodeId)) continue;
    processed.add(nodeId);

    nodePositions.set(nodeId, { x: x * 3, y: -y * 2 });

    // Find connected nodes
    const outgoing = edgesArray.filter((e) => e.from === nodeId);
    if (outgoing.length > 1) {
      // Multiple children - spread horizontally
      outgoing.forEach((edge) => {
        if (!processed.has(edge.to)) {
          queue.push(edge.to);
        }
      });
      y++;
      x = 0;
    } else if (outgoing.length === 1) {
      queue.push(outgoing[0].to);
      y++;
    }
    x++;
  }

  // Handle any unprocessed nodes
  for (const nodeId of nodes.keys()) {
    if (!nodePositions.has(nodeId)) {
      nodePositions.set(nodeId, { x: x * 3, y: -y * 2 });
      x++;
    }
  }

  // Build TikZ output
  let tikz = '\\begin{tikzpicture}[node distance=2cm, auto,\n';
  tikz += '  every node/.style={font=\\small},\n';
  tikz +=
    '  rect/.style={rectangle, draw, minimum width=2cm, minimum height=0.8cm, text centered},\n';
  tikz +=
    '  rounded/.style={rectangle, draw, rounded corners, minimum width=2cm, minimum height=0.8cm, text centered},\n';
  tikz +=
    '  diamond/.style={diamond, draw, aspect=2, minimum width=1cm, text centered},\n';
  tikz +=
    '  circ/.style={circle, draw, minimum size=1cm, text centered}]\n\n';

  // Add nodes
  for (const [id, { label, shape }] of nodes) {
    const pos = nodePositions.get(id) || { x: 0, y: 0 };
    let style = 'rect';
    if (shape.includes('rounded')) style = 'rounded';
    if (shape.includes('diamond')) style = 'diamond';
    if (shape.includes('circle')) style = 'circ';

    const escapedLabel = label.replace(/[_#$%&{}]/g, '\\$&');
    tikz += `  \\node[${style}] (${id}) at (${pos.x}, ${pos.y}) {${escapedLabel}};\n`;
  }

  tikz += '\n';

  // Add edges
  for (const edge of edgesArray) {
    const arrowStyle = edge.style === '->' ? '->' : '-';
    if (edge.label) {
      const escapedLabel = edge.label.replace(/[_#$%&{}]/g, '\\$&');
      tikz += `  \\draw[${arrowStyle}] (${edge.from}) -- node[midway, above, font=\\scriptsize] {${escapedLabel}} (${edge.to});\n`;
    } else {
      tikz += `  \\draw[${arrowStyle}] (${edge.from}) -- (${edge.to});\n`;
    }
  }

  tikz += '\\end{tikzpicture}';

  return tikz;
}

/**
 * Convert Mermaid sequence diagram to TikZ
 */
export function sequenceDiagramToTikz(mermaidCode: string): string {
  const lines = mermaidCode.trim().split('\n');
  const participants: string[] = [];
  const messages: Array<{
    from: number;
    to: number;
    label: string;
    type: string;
  }> = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip diagram type declaration
    if (trimmed.match(/^sequenceDiagram/i)) continue;

    // Parse participant
    const participantMatch = trimmed.match(
      /^participant\s+(\w+)(?:\s+as\s+(.+))?$/i
    );
    if (participantMatch) {
      participants.push(participantMatch[2] || participantMatch[1]);
      continue;
    }

    // Parse message: A->>B: message or A-->>B: message
    const msgMatch = trimmed.match(
      /^(\w+)\s*(->>|-->>|->|-->)\s*(\w+)\s*:\s*(.+)$/
    );
    if (msgMatch) {
      const fromIdx =
        participants.indexOf(msgMatch[1]) === -1
          ? (participants.push(msgMatch[1]), participants.length - 1)
          : participants.indexOf(msgMatch[1]);
      const toIdx =
        participants.indexOf(msgMatch[3]) === -1
          ? (participants.push(msgMatch[3]), participants.length - 1)
          : participants.indexOf(msgMatch[3]);

      messages.push({
        from: fromIdx,
        to: toIdx,
        label: msgMatch[4],
        type: msgMatch[2].includes('--') ? 'dashed' : 'solid',
      });
    }
  }

  // Generate TikZ
  let tikz = '\\begin{tikzpicture}[\n';
  tikz +=
    '  participant/.style={rectangle, draw, minimum width=1.5cm, minimum height=0.6cm, font=\\small},\n';
  tikz += '  msg/.style={->, >=stealth},\n';
  tikz += '  msgdash/.style={->, >=stealth, dashed}]\n\n';

  const spacing = 3;

  // Draw participants
  for (let i = 0; i < participants.length; i++) {
    const escapedName = participants[i].replace(/[_#$%&{}]/g, '\\$&');
    tikz += `  \\node[participant] (p${i}) at (${i * spacing}, 0) {${escapedName}};\n`;
    const lifelineEnd = -messages.length - 1;
    tikz += `  \\draw[dashed] (p${i}.south) -- (${i * spacing}, ${lifelineEnd});\n`;
  }

  tikz += '\n';

  // Draw messages
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    const y = -i - 1;
    const style = msg.type === 'dashed' ? 'msgdash' : 'msg';
    const escapedLabel = msg.label.replace(/[_#$%&{}]/g, '\\$&');
    tikz += `  \\draw[${style}] (${msg.from * spacing}, ${y}) -- node[above, font=\\scriptsize] {${escapedLabel}} (${msg.to * spacing}, ${y});\n`;
  }

  tikz += '\\end{tikzpicture}';

  return tikz;
}
