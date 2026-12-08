import { useMemo, useState } from 'react';
import { ArrowUp, ChevronDown, ChevronRight, GitBranch, Trash2 } from 'lucide-react';
import { findNode, getPathToNode } from '../../../shared/moveTree';
import { MOVE_CLASS_META, type MoveNode } from '../../../shared/types';
import { MoveBadge } from '../Board/MoveBadge';

interface MoveListProps {
  root: MoveNode;
  currentId: string;
  onSelectNode: (nodeId: string) => void;
  onPromoteVariation: (nodeId: string) => void;
  onDeleteVariation: (nodeId: string) => void;
}

interface MainRow {
  moveNumber: number;
  white: MoveNode | null;
  black: MoveNode | null;
  whiteVariations: Array<{ branchHead: MoveNode; moveNumber: number; isBlackMove: boolean }>;
  blackVariations: Array<{ branchHead: MoveNode; moveNumber: number; isBlackMove: boolean }>;
}

function parseStartTurnAndMoveNum(fen: string): { turn: 'w' | 'b'; moveNum: number } {
  const parts = fen.trim().split(/\s+/);
  const turn = parts[1] === 'b' ? 'b' : 'w';
  const parsedNum = Number.parseInt(parts[5] ?? '1', 10);
  return {
    turn,
    moveNum: Number.isNaN(parsedNum) || parsedNum < 1 ? 1 : parsedNum
  };
}

function countChainLength(head: MoveNode): number {
  let count = 0;
  let cursor: MoveNode | undefined = head;
  while (cursor) {
    count++;
    cursor = cursor.children[0];
  }
  return count;
}

interface VariationBranchProps {
  branchHead: MoveNode;
  startMoveNumber: number;
  startsAsBlack: boolean;
  depth: number;
  currentId: string;
  collapsedIds: Set<string>;
  onToggleCollapse: (branchId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onPromoteVariation: (nodeId: string) => void;
  onDeleteVariation: (nodeId: string) => void;
}

function VariationBranch({
  branchHead,
  startMoveNumber,
  startsAsBlack,
  depth,
  currentId,
  collapsedIds,
  onToggleCollapse,
  onSelectNode,
  onPromoteVariation,
  onDeleteVariation
}: VariationBranchProps) {
  const containsCurrent = Boolean(findNode(branchHead, currentId));
  const isCollapsed = !containsCurrent && collapsedIds.has(branchHead.id);
  const chainLength = useMemo(() => countChainLength(branchHead), [branchHead]);

  // Flatten this variation's own main chain and track sub-variations along it
  const items = useMemo(() => {
    const out: Array<{
      node: MoveNode;
      moveNumber: number;
      isBlack: boolean;
      subVariations: Array<{ head: MoveNode; moveNumber: number; startsAsBlack: boolean }>;
    }> = [];

    let cursor: MoveNode | undefined = branchHead;
    let moveNum = startMoveNumber;
    let isBlack = startsAsBlack;

    while (cursor) {
      const nextMain: MoveNode | undefined = cursor.children[0];
      const nextIsBlack = !isBlack;
      const nextMoveNum = isBlack ? moveNum + 1 : moveNum;
      const subVariations = cursor.children.slice(1).map((alt) => ({
        head: alt,
        moveNumber: nextMoveNum,
        startsAsBlack: nextIsBlack
      }));

      out.push({
        node: cursor,
        moveNumber: moveNum,
        isBlack,
        subVariations
      });

      cursor = nextMain;
      isBlack = nextIsBlack;
      moveNum = nextMoveNum;
    }
    return out;
  }, [branchHead, startMoveNumber, startsAsBlack]);

  return (
    <div
      data-testid={`variation-branch-${branchHead.id}`}
      data-variation-depth={depth}
      className="my-1 rounded-lg border border-cyan-400/20 bg-[#060911]/75 px-2.5 py-1.5 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onToggleCollapse(branchHead.id)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300/85 hover:text-cyan-200"
        >
          {isCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
          <GitBranch className="h-3 w-3" />
          <span>
            L{depth} • {startMoveNumber}
            {startsAsBlack ? '...' : '.'} {branchHead.san}
          </span>
          {isCollapsed && (
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
              +{chainLength}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Promote variation"
            onClick={() => onPromoteVariation(branchHead.id)}
            className="rounded p-1 text-zinc-400 transition hover:bg-cyan-500/15 hover:text-cyan-200"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Delete variation"
            onClick={() => onDeleteVariation(branchHead.id)}
            className="rounded p-1 text-zinc-400 transition hover:bg-rose-500/20 hover:text-rose-300"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="mt-1.5 space-y-1 border-l border-cyan-400/25 pl-2">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {items.map((item, idx) => {
              const isActive = item.node.id === currentId;
              const showNum = !item.isBlack || idx === 0;
              return (
                <span key={item.node.id} className="inline-flex items-center gap-1">
                  {showNum && (
                    <span className="font-mono text-[11px] text-zinc-500">
                      {item.moveNumber}
                      {item.isBlack ? '...' : '.'}
                    </span>
                  )}
                  <button
                    type="button"
                    data-node-id={item.node.id}
                    onClick={() => onSelectNode(item.node.id)}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs transition ${
                      isActive
                        ? 'bg-cyan-400/25 text-cyan-100 ring-1 ring-cyan-400'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{item.node.san}</span>
                    {item.node.classification && (
                      <span
                        className="text-[10px]"
                        style={{ color: MOVE_CLASS_META[item.node.classification].bgColor }}
                      >
                        {MOVE_CLASS_META[item.node.classification].symbol}
                      </span>
                    )}
                  </button>
                </span>
              );
            })}
          </div>

          {items.map((item) =>
            item.subVariations.map((sub) => (
              <VariationBranch
                key={sub.head.id}
                branchHead={sub.head}
                startMoveNumber={sub.moveNumber}
                startsAsBlack={sub.startsAsBlack}
                depth={depth + 1}
                currentId={currentId}
                collapsedIds={collapsedIds}
                onToggleCollapse={onToggleCollapse}
                onSelectNode={onSelectNode}
                onPromoteVariation={onPromoteVariation}
                onDeleteVariation={onDeleteVariation}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function MoveList({
  root,
  currentId,
  onSelectNode,
  onPromoteVariation,
  onDeleteVariation
}: MoveListProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const toggleCollapse = (branchId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(branchId)) next.delete(branchId);
      else next.add(branchId);
      return next;
    });
  };

  const rows = useMemo(() => {
    const { turn: startTurn, moveNum: startMoveNum } = parseStartTurnAndMoveNum(root.fen);
    const out: MainRow[] = [];

    let parent: MoveNode = root;
    let isBlack = startTurn === 'b';
    let moveNum = startMoveNum;

    while (parent.children[0]) {
      if (isBlack) {
        const black = parent.children[0];
        const blackVariations = parent.children.slice(1).map((head) => ({
          branchHead: head,
          moveNumber: moveNum,
          isBlackMove: true
        }));
        out.push({
          moveNumber: moveNum,
          white: null,
          black,
          whiteVariations: [],
          blackVariations
        });
        parent = black;
        isBlack = false;
        moveNum++;
      } else {
        const white = parent.children[0];
        const whiteVariations = parent.children.slice(1).map((head) => ({
          branchHead: head,
          moveNumber: moveNum,
          isBlackMove: false
        }));
        const black = white.children[0] ?? null;
        const blackVariations = white.children.slice(1).map((head) => ({
          branchHead: head,
          moveNumber: moveNum,
          isBlackMove: true
        }));

        out.push({
          moveNumber: moveNum,
          white,
          black,
          whiteVariations,
          blackVariations
        });

        if (!black) break;
        parent = black;
        isBlack = false;
        moveNum++;
      }
    }

    return out;
  }, [root]);

  const activePath = useMemo(() => getPathToNode(root, currentId), [root, currentId]);
  const ply = Math.max(0, activePath.length - 1);

  return (
    <div
      data-testid="move-list"
      className="flex h-full flex-col rounded-2xl border border-cyan-400/25 bg-[#0b1222]/85 p-3 shadow-[0_0_24px_rgba(0,240,255,0.08)] backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-cyan-400/20 pb-2">
        <span className="text-xs font-semibold tracking-wider text-cyan-300 uppercase">
          Move Tree
        </span>
        <span className="font-mono text-[11px] text-zinc-400">Ply {ply}</span>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-cyan-400/20 bg-[#060911]/60 p-6 text-center text-xs text-zinc-500">
          Play a move on the board by dragging or clicking pieces to start building the move tree.
        </div>
      ) : (
        <div className="flex-1 space-y-1 overflow-y-auto pr-1">
          {rows.map((row) => (
            <div key={`${row.moveNumber}-${row.white?.id ?? row.black?.id ?? 'row'}`}>
              <div className="grid grid-cols-[2.5rem_1fr_1fr] items-center gap-1 rounded-md px-1 py-0.5 text-xs hover:bg-white/[0.03]">
                <span className="font-mono text-[11px] text-zinc-500">{row.moveNumber}.</span>

                {row.white ? (
                  <button
                    type="button"
                    data-node-id={row.white.id}
                    onClick={() => onSelectNode(row.white!.id)}
                    className={`flex items-center justify-between gap-1 rounded px-2 py-1 text-left font-mono transition ${
                      row.white.id === currentId
                        ? 'bg-cyan-400/25 text-cyan-100 ring-1 ring-cyan-400'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{row.white.san}</span>
                    {row.white.classification && (
                      <MoveBadge classification={row.white.classification} size="inline" />
                    )}
                  </button>
                ) : (
                  <span className="px-2 py-1 font-mono text-zinc-600">...</span>
                )}

                {row.black ? (
                  <button
                    type="button"
                    data-node-id={row.black.id}
                    onClick={() => onSelectNode(row.black!.id)}
                    className={`flex items-center justify-between gap-1 rounded px-2 py-1 text-left font-mono transition ${
                      row.black.id === currentId
                        ? 'bg-cyan-400/25 text-cyan-100 ring-1 ring-cyan-400'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{row.black.san}</span>
                    {row.black.classification && (
                      <MoveBadge classification={row.black.classification} size="inline" />
                    )}
                  </button>
                ) : (
                  <span />
                )}
              </div>

              {row.whiteVariations.map((v) => (
                <VariationBranch
                  key={v.branchHead.id}
                  branchHead={v.branchHead}
                  startMoveNumber={v.moveNumber}
                  startsAsBlack={v.isBlackMove}
                  depth={1}
                  currentId={currentId}
                  collapsedIds={collapsedIds}
                  onToggleCollapse={toggleCollapse}
                  onSelectNode={onSelectNode}
                  onPromoteVariation={onPromoteVariation}
                  onDeleteVariation={onDeleteVariation}
                />
              ))}

              {row.blackVariations.map((v) => (
                <VariationBranch
                  key={v.branchHead.id}
                  branchHead={v.branchHead}
                  startMoveNumber={v.moveNumber}
                  startsAsBlack={v.isBlackMove}
                  depth={1}
                  currentId={currentId}
                  collapsedIds={collapsedIds}
                  onToggleCollapse={toggleCollapse}
                  onSelectNode={onSelectNode}
                  onPromoteVariation={onPromoteVariation}
                  onDeleteVariation={onDeleteVariation}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
