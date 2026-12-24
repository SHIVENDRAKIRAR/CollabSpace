import React, { useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useDroppable,
  useSensor,
  useSensors,
  DragOverlay,
  pointerWithin,
  closestCorners,
} from "@dnd-kit/core";
import {
  useSortable,
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Plus,
  CalendarDays,
  MessageSquare,
  Paperclip,
  CheckSquare,
  CircleDashed,
  Circle,
  CircleDot,
  ScanEye,
  CircleCheck,
} from "lucide-react";
import { stages, colors, day } from "../shared";
import { Avatar, Priority } from "./ui";
export const short = (s: string) =>
  s
    ? new Date(s + "T12:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "";
function Art({ blue }: any) {
  return (
    <svg
      className="art"
      viewBox="0 0 240 86"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <rect width="240" height="86" fill={blue ? "#c1e4ff" : "#e4d9ff"} />
      {blue ? (
        <>
          <circle cx="170" cy="32" r="20" fill="#fff4b3" />
          <path d="M0 80 Q55 -14 122 58 T270 30V90H0" fill="#7397ee" />
          <path d="M0 74 Q60 108 157 52 T260 63 V90H0" fill="#334eb3" />
          <path d="M0 35 Q50 31 120 96H0" fill="#90d6bd" />
        </>
      ) : (
        <g transform="rotate(-24 120 43)">
          {Array.from({ length: 14 }, (_, i) => (
            <ellipse
              key={i}
              cx={55 + i * 10}
              cy={43}
              rx="32"
              ry="53"
              stroke={i % 3 === 0 ? "#fff" : "#dbcdff"}
              fill={i < 7 ? "#7355ed" : "#a088ff"}
              strokeWidth="1.5"
            />
          ))}
        </g>
      )}
    </svg>
  );
}
export function Tag({ label }: any) {
  const hue =
    {
      Design: 269,
      Product: 207,
      Research: 174,
      Engineering: 222,
      Testing: 42,
      Marketing: 342,
    }[label] || 156;
  return (
    <span
      className="tag"
      style={{
        background: "hsla(" + hue + ",85%,62%,.13)",
        color: "hsl(" + hue + ",55%,46%)",
      }}
    >
      {label}
    </span>
  );
}
function Face({ t, x }: any) {
  const n = x.comments.filter((a) => a.task === t.id).length,
    f = x.files.filter((a) => a.task === t.id).length;
  return (
    <>
      <div className="row between">
        <small>{x.code(t)}</small>
        <Priority value={t.priority} />
      </div>
      {x.me.demo && [4, 7].includes(t.num) && <Art blue={t.num === 7} />}
      <strong>{t.title}</strong>
      <div className="row wrap">
        {t.labels.map((l) => (
          <Tag key={l} label={l} />
        ))}
      </div>
      <div className="row foot">
        {t.due && (
          <span className={t.due < day() && t.status !== "Done" ? "late" : ""}>
            <CalendarDays />
            {short(t.due)}
          </span>
        )}
        {!!n && (
          <span>
            <MessageSquare />
            {n}
          </span>
        )}
        {!!f && (
          <span>
            <Paperclip />
            {f}
          </span>
        )}
        {!!t.sub.length && (
          <span>
            <CheckSquare />
            {t.sub.filter((a) => a.done).length}/{t.sub.length}
          </span>
        )}
        <i />
        <Avatar person={x.person(t.assignee)} size={23} />
      </div>
    </>
  );
}
function Card({ t, x }: any) {
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: t.id });
  return (
    <article
      className="card"
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.25 : 1,
      }}
      onClick={() => x.open("Task", t)}
      onDoubleClick={() => x.open("Task", t)}
    >
      <Face t={t} x={x} />
    </article>
  );
}
function Column({ status, x, items, i }: any) {
  const { setNodeRef, isOver } = useDroppable({ id: status }),
    Icon = [CircleDashed, Circle, CircleDot, ScanEye, CircleCheck][i];
  return (
    <section ref={setNodeRef} className={"column " + (isOver ? "over" : "")}>
      <div className="row colhead">
        <Icon color={colors[i]} />
        <b>{status}</b>
        <small>{items.length}</small>
        <i />
        <button aria-label={"Add to " + status} onClick={() => x.add(status)}>
          <Plus />
        </button>
      </div>
      <SortableContext
        items={items.map((t) => t.id)}
        strategy={verticalListSortingStrategy}
      >
        {items.map((t) => (
          <Card key={t.id} t={t} x={x} />
        ))}
      </SortableContext>
      <button className="add" onClick={() => x.add(status)}>
        <Plus />
        Add task
      </button>
    </section>
  );
}
export default function Board({ x, items }: any) {
  const [drag, D] = useState<any>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(a) => {
        const hits = pointerWithin(a);
        return hits.length
          ? hits.sort(
              (a, b) =>
                Number(stages.includes(String(a.id))) -
                Number(stages.includes(String(b.id))),
            )
          : closestCorners(a);
      }}
      onDragStart={(e) => D(items.find((t) => t.id === e.active.id))}
      onDragCancel={() => D(null)}
      onDragEnd={({ over, active }) => {
        D(null);
        if (!over || over.id === active.id) return;
        const hit = items.find((t) => t.id === over.id),
          status = hit?.status || over.id;
        const list = items.filter(
          (t) => t.status === status && t.id !== drag.id,
        );
        let idx = hit ? list.indexOf(hit) : list.length;
        if (hit && drag.status === status && drag.pos < hit.pos) idx++;
        const pos =
          ((list[idx - 1]?.pos ?? (list[idx]?.pos ?? 0) - 2048) +
            (list[idx]?.pos ?? (list[idx - 1]?.pos ?? 0) + 2048)) /
          2;
        x.move({ ...drag, status, pos });
      }}
    >
      <div className="board">
        {stages.map((s, i) => (
          <Column
            key={s}
            i={i}
            x={x}
            status={s}
            items={items.filter((t) => t.status === s)}
          />
        ))}
      </div>
      <DragOverlay>
        {drag && (
          <article className="card moving">
            <Face t={drag} x={x} />
          </article>
        )}
      </DragOverlay>
    </DndContext>
  );
}
