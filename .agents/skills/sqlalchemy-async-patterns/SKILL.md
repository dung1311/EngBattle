---
name: sqlalchemy-async-patterns
description: >-
  Best practices and mandatory patterns for SQLAlchemy 2.0 Async with asyncpg and FastAPI.
  Use when writing, optimizing, or refactoring async database queries, ORM models, relationships,
  session mutations, and preventing MissingGreenlet exceptions.
---

# SQLAlchemy 2.0 Async & asyncpg Best Practices

This skill outlines mandatory patterns and strict anti-patterns when working with SQLAlchemy 2.0 AsyncSession, PostgreSQL (asyncpg), and FastAPI response serializers in EngBattle.

---

## 1. The Core Rule: Zero Lazy-Loading in Async Mode

SQLAlchemy 2.0 with `asyncpg` strictly forbids synchronous lazy-loading of relationships. Attempting to access or assign to an unloaded relationship without an active `greenlet_spawn` will trigger:
`sqlalchemy.exc.MissingGreenlet: greenlet_spawn has not been called; can't call await_() here.`

### Critical Anti-Patterns (NEVER DO THIS):
1. **Never assign to an unloaded relationship collection**:
   ```python
   # ❌ WRONG: Triggers MissingGreenlet because room.participants is not loaded in memory
   room = Room(...)
   db.add(room)
   await db.flush()
   room.participants = [host_participant]  # FAILS!
   ```
2. **Never return a freshly created model directly if the response serializer traverses child relationships**:
   ```python
   # ❌ WRONG: Pydantic serializer accesses p.user or room.exam, which are unloaded
   room = Room(...)
   db.add(room)
   await db.commit()
   return room  # FAILS on serialization!
   ```

---

## 2. Correct Patterns

### Pattern A: Link via Foreign Keys, Then Fetch with Eager Loading
Always link child rows via foreign keys (`room_id=room.id`), commit, and fetch the complete entity using explicit `selectinload`:
```python
# ✅ CORRECT
room = Room(...)
db.add(room)
await db.flush()

participant = RoomParticipant(
    room_id=room.id,
    user_id=user.id,
    role="host",
)
db.add(participant)
await db.commit()

# Always reload via eager-loaded query before passing to Pydantic serializer
return await RoomService.get_room_by_code(db, room.room_code)
```

### Pattern B: Required selectinload Structure
For any endpoint returning nested models (e.g. `RoomDetailResponse` requiring `participants` and each participant's `user`), always eagerly load the full tree:
```python
stmt = (
    select(Room)
    .where(Room.room_code == code)
    .options(
        selectinload(Room.participants).selectinload(RoomParticipant.user),
        selectinload(Room.exam),
    )
)
```

### Pattern C: When can `return entity` directly be used?
You can only safely return the in-memory object if:
1. The entity was **already fetched** at the start of the function using `selectinload` for all child relationships.
2. The mutation was **only to scalar columns** (e.g., `room.status = "in_progress"` or `participant.is_ready = True`).
3. `expire_on_commit=False` is set in the session maker.
*Note: If new child records were inserted (like `join_room`), always reload via eager-loaded query to ensure database-generated fields (`id`, `created_at`) are fully populated.*
