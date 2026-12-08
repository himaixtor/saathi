import React from 'react';

/**
 * Simple markdown renderer that supports:
 * - **bold text**
 * - *italic text*
 * - Line breaks (\n)
 * - Code blocks with backticks
 */
export default function MarkdownText({ text }) {
  if (!text) return null;

  // Split text by line breaks first
  const lines = text.split('\n');

  return (
    <div style={{ whiteSpace: 'pre-wrap', wordWrap: 'break-word' }}>
      {lines.map((line, lineIdx) => {
        if (!line.trim()) {
          // Empty line
          return <div key={lineIdx} style={{ height: '0.5em' }} />;
        }

        // Split line into parts for markdown processing
        const parts = [];
        let currentPart = '';
        let i = 0;

        while (i < line.length) {
          // Bold text: **text**
          if (line[i] === '*' && line[i + 1] === '*') {
            if (currentPart) {
              parts.push({ type: 'text', content: currentPart });
              currentPart = '';
            }

            i += 2;
            let boldContent = '';
            while (i < line.length) {
              if (line[i] === '*' && line[i + 1] === '*') {
                parts.push({ type: 'bold', content: boldContent });
                i += 2;
                break;
              }
              boldContent += line[i];
              i++;
            }
          }
          // Italic text: *text* (but not **)
          else if (line[i] === '*' && line[i + 1] !== '*') {
            if (currentPart) {
              parts.push({ type: 'text', content: currentPart });
              currentPart = '';
            }

            i++;
            let italicContent = '';
            while (i < line.length) {
              if (line[i] === '*' && (i === 0 || line[i - 1] !== '\\')) {
                parts.push({ type: 'italic', content: italicContent });
                i++;
                break;
              }
              italicContent += line[i];
              i++;
            }
          }
          // Inline code: `code`
          else if (line[i] === '`') {
            if (currentPart) {
              parts.push({ type: 'text', content: currentPart });
              currentPart = '';
            }

            i++;
            let codeContent = '';
            while (i < line.length && line[i] !== '`') {
              codeContent += line[i];
              i++;
            }
            if (line[i] === '`') i++;

            parts.push({ type: 'code', content: codeContent });
          } else {
            currentPart += line[i];
            i++;
          }
        }

        if (currentPart) {
          parts.push({ type: 'text', content: currentPart });
        }

        return (
          <div key={lineIdx}>
            {parts.length === 0 ? (
              <span>&nbsp;</span>
            ) : (
              parts.map((part, partIdx) => {
                switch (part.type) {
                  case 'bold':
                    return (
                      <strong key={partIdx} style={{ fontWeight: 600 }}>
                        {part.content}
                      </strong>
                    );
                  case 'italic':
                    return (
                      <em key={partIdx} style={{ fontStyle: 'italic' }}>
                        {part.content}
                      </em>
                    );
                  case 'code':
                    return (
                      <code
                        key={partIdx}
                        style={{
                          backgroundColor: 'rgba(0,0,0,0.1)',
                          padding: '2px 4px',
                          borderRadius: '3px',
                          fontFamily: 'monospace',
                          fontSize: '0.9em',
                        }}
                      >
                        {part.content}
                      </code>
                    );
                  case 'text':
                  default:
                    return <span key={partIdx}>{part.content}</span>;
                }
              })
            )}
          </div>
        );
      })}
    </div>
  );
}
