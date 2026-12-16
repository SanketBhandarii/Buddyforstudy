/* AUTOMATICALLY GENERATED CODE DO NOT MODIFY */
/*   To generate run: "serverpod generate"    */

// ignore_for_file: implementation_imports
// ignore_for_file: library_private_types_in_public_api
// ignore_for_file: non_constant_identifier_names
// ignore_for_file: public_member_api_docs
// ignore_for_file: type_literal_in_constant_pattern
// ignore_for_file: use_super_parameters
// ignore_for_file: invalid_use_of_internal_member

// ignore_for_file: no_leading_underscores_for_library_prefixes
import 'dart:async' as _ida;
import 'package:serverpod/serverpod.dart' as _is;

abstract class StudyBookmark
    implements _is.TableRow<int?>, _is.ProtocolSerialization {
  StudyBookmark._({
    this.id,
    required this.bookId,
    required this.chapter,
    required this.pageId,
    required this.title,
    required this.subject,
    this.note,
    required this.createdAt,
  });

  factory StudyBookmark({
    int? id,
    required String bookId,
    required int chapter,
    required String pageId,
    required String title,
    required String subject,
    String? note,
    required DateTime createdAt,
  }) = _StudyBookmarkImpl;

  factory StudyBookmark.fromJson(Map<String, dynamic> jsonSerialization) {
    return StudyBookmark(
      id: jsonSerialization['id'] as int?,
      bookId: jsonSerialization['bookId'] as String,
      chapter: jsonSerialization['chapter'] as int,
      pageId: jsonSerialization['pageId'] as String,
      title: jsonSerialization['title'] as String,
      subject: jsonSerialization['subject'] as String,
      note: jsonSerialization['note'] as String?,
      createdAt: _is.DateTimeJsonExtension.fromJson(
        jsonSerialization['createdAt'],
      ),
    );
  }

  static final t = StudyBookmarkTable();

  static const db = StudyBookmarkRepository._();

  @override
  int? id;

  String bookId;

  int chapter;

  String pageId;

  String title;

  String subject;

  String? note;

  DateTime createdAt;

  @override
  _is.Table<int?> get table => t;

  /// Returns a shallow copy of this [StudyBookmark]
  /// with some or all fields replaced by the given arguments.
  @_is.useResult
  StudyBookmark copyWith({
    int? id,
    String? bookId,
    int? chapter,
    String? pageId,
    String? title,
    String? subject,
    String? note,
    DateTime? createdAt,
  });
  @override
  Map<String, dynamic> toJson() {
    return {
      '__className__': 'StudyBookmark',
      if (id != null) 'id': id,
      'bookId': bookId,
      'chapter': chapter,
      'pageId': pageId,
      'title': title,
      'subject': subject,
      if (note != null) 'note': note,
      'createdAt': createdAt.toJson(),
    };
  }

  @override
  Map<String, dynamic> toJsonForProtocol() {
    return {
      '__className__': 'StudyBookmark',
      if (id != null) 'id': id,
      'bookId': bookId,
      'chapter': chapter,
      'pageId': pageId,
      'title': title,
      'subject': subject,
      if (note != null) 'note': note,
      'createdAt': createdAt.toJson(),
    };
  }

  static StudyBookmarkInclude include() {
    return StudyBookmarkInclude._();
  }

  static StudyBookmarkIncludeList includeList({
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    int? limit,
    int? offset,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    StudyBookmarkInclude? include,
  }) {
    return StudyBookmarkIncludeList._(
      where: where,
      limit: limit,
      offset: offset,
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      include: include,
    );
  }

  @override
  String toString() {
    return _is.SerializationManager.encode(this);
  }
}

class _Undefined {}

class _StudyBookmarkImpl extends StudyBookmark {
  _StudyBookmarkImpl({
    int? id,
    required String bookId,
    required int chapter,
    required String pageId,
    required String title,
    required String subject,
    String? note,
    required DateTime createdAt,
  }) : super._(
         id: id,
         bookId: bookId,
         chapter: chapter,
         pageId: pageId,
         title: title,
         subject: subject,
         note: note,
         createdAt: createdAt,
       );

  /// Returns a shallow copy of this [StudyBookmark]
  /// with some or all fields replaced by the given arguments.
  @_is.useResult
  @override
  StudyBookmark copyWith({
    Object? id = _Undefined,
    String? bookId,
    int? chapter,
    String? pageId,
    String? title,
    String? subject,
    Object? note = _Undefined,
    DateTime? createdAt,
  }) {
    return StudyBookmark(
      id: id is int? ? id : this.id,
      bookId: bookId ?? this.bookId,
      chapter: chapter ?? this.chapter,
      pageId: pageId ?? this.pageId,
      title: title ?? this.title,
      subject: subject ?? this.subject,
      note: note is String? ? note : this.note,
      createdAt: createdAt ?? this.createdAt,
    );
  }
}

class StudyBookmarkUpdateTable extends _is.UpdateTable<StudyBookmarkTable> {
  StudyBookmarkUpdateTable(super.table);

  _is.ColumnValue<String, String> bookId(String value) => _is.ColumnValue(
    table.bookId,
    value,
  );

  _is.ColumnValue<int, int> chapter(int value) => _is.ColumnValue(
    table.chapter,
    value,
  );

  _is.ColumnValue<String, String> pageId(String value) => _is.ColumnValue(
    table.pageId,
    value,
  );

  _is.ColumnValue<String, String> title(String value) => _is.ColumnValue(
    table.title,
    value,
  );

  _is.ColumnValue<String, String> subject(String value) => _is.ColumnValue(
    table.subject,
    value,
  );

  _is.ColumnValue<String, String> note(String? value) => _is.ColumnValue(
    table.note,
    value,
  );

  _is.ColumnValue<DateTime, DateTime> createdAt(DateTime value) =>
      _is.ColumnValue(
        table.createdAt,
        value,
      );
}

class StudyBookmarkTable extends _is.Table<int?> {
  StudyBookmarkTable({super.tableRelation})
    : super(tableName: 'study_bookmark') {
    updateTable = StudyBookmarkUpdateTable(this);
    bookId = _is.ColumnString(
      'bookId',
      this,
    );
    chapter = _is.ColumnInt(
      'chapter',
      this,
    );
    pageId = _is.ColumnString(
      'pageId',
      this,
    );
    title = _is.ColumnString(
      'title',
      this,
    );
    subject = _is.ColumnString(
      'subject',
      this,
    );
    note = _is.ColumnString(
      'note',
      this,
    );
    createdAt = _is.ColumnDateTime(
      'createdAt',
      this,
    );
  }

  late final StudyBookmarkUpdateTable updateTable;

  late final _is.ColumnString bookId;

  late final _is.ColumnInt chapter;

  late final _is.ColumnString pageId;

  late final _is.ColumnString title;

  late final _is.ColumnString subject;

  late final _is.ColumnString note;

  late final _is.ColumnDateTime createdAt;

  @override
  List<_is.Column> get columns => [
    id,
    bookId,
    chapter,
    pageId,
    title,
    subject,
    note,
    createdAt,
  ];
}

class StudyBookmarkInclude extends _is.IncludeObject {
  StudyBookmarkInclude._();

  @override
  Map<String, _is.Include?> get includes => {};

  @override
  _is.Table<int?> get table => StudyBookmark.t;
}

class StudyBookmarkIncludeList extends _is.IncludeList {
  StudyBookmarkIncludeList._({
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    super.limit,
    super.offset,
    super.orderBy,
    super.orderByList,
    super.include,
  }) {
    super.where = where?.call(StudyBookmark.t);
  }

  @override
  Map<String, _is.Include?> get includes => include?.includes ?? {};

  @override
  _is.Table<int?> get table => StudyBookmark.t;
}

class StudyBookmarkRepository {
  const StudyBookmarkRepository._();

  /// Returns a list of [StudyBookmark]s matching the given query parameters.
  ///
  /// Use [where] to specify which items to include in the return value.
  /// If none is specified, all items will be returned.
  ///
  /// To specify the order of the items use [orderBy] or [orderByList]
  /// when sorting by multiple columns.
  ///
  /// The maximum number of items can be set by [limit]. If no limit is set,
  /// all items matching the query will be returned.
  ///
  /// [offset] defines how many items to skip, after which [limit] (or all)
  /// items are read from the database.
  ///
  /// ```dart
  /// var persons = await Persons.db.find(
  ///   session,
  ///   where: (t) => t.lastName.equals('Jones'),
  ///   orderBy: (t) => t.firstName,
  ///   limit: 100,
  /// );
  /// ```
  Future<List<StudyBookmark>> find(
    _is.DatabaseSession session, {
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    int? limit,
    int? offset,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    _is.Transaction? transaction,
    _is.LockMode? lockMode,
    _is.LockBehavior? lockBehavior,
  }) async {
    return session.db.find<StudyBookmark>(
      where: where?.call(StudyBookmark.t),
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      limit: limit,
      offset: offset,
      transaction: transaction,
      lockMode: lockMode,
      lockBehavior: lockBehavior,
    );
  }

  /// Emits [StudyBookmark]s matching the given query parameters every time the
  /// source tables are modified.
  ///
  /// Use [where] to specify which items to include in the return value.
  /// If none is specified, all items will be returned.
  ///
  /// To specify the order of the items use [orderBy] or [orderByList]
  /// when sorting by multiple columns.
  ///
  /// The maximum number of items can be set by [limit]. If no limit is set,
  /// all items matching the query will be returned.
  ///
  /// [offset] defines how many items to skip, after which [limit] (or all)
  /// items are read from the database.
  ///
  /// Use [throttle] to specify the minimum interval between queries. It can
  /// also be set to `null`, in which case the stream will only be throttled
  /// when its subscription is paused.
  ///
  /// Source tables are collected from the queried table, [where], [orderBy],
  /// [orderByList], and the [include] graph. [alsoTriggerOnTables] is added
  /// to that set. Pass [Table] instances such as `StudyBookmark.t`.
  ///
  /// Raw [Expression] SQL is not inspected. Tables referenced only in raw
  /// SQL must be passed via [alsoTriggerOnTables].
  ///
  /// The stream always reads committed state and never joins an ambient
  /// [Transaction]. Emissions for a write fire after that write commits.
  ///
  /// Currently only supported on SQLite. Calling this method on PostgreSQL
  /// throws an [UnsupportedError].
  ///
  /// ```dart
  /// var subscription = Persons.db.watch(
  ///   session,
  ///   where: (t) => t.lastName.equals('Jones'),
  ///   orderBy: (t) => t.firstName,
  ///   limit: 100,
  /// ).listen((persons) {
  ///   // Handle the latest matching rows.
  /// });
  /// ```
  _ida.Stream<List<StudyBookmark>> watch(
    _is.DatabaseSession session, {
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    int? limit,
    int? offset,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    Duration? throttle = const Duration(milliseconds: 30),
    Iterable<_is.Table>? alsoTriggerOnTables,
  }) {
    return session.db.watch<StudyBookmark>(
      where: where?.call(StudyBookmark.t),
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      limit: limit,
      offset: offset,
      throttle: throttle,
      alsoTriggerOnTables: alsoTriggerOnTables,
    );
  }

  /// Returns the first matching [StudyBookmark] matching the given query parameters.
  ///
  /// Use [where] to specify which items to include in the return value.
  /// If none is specified, all items will be returned.
  ///
  /// To specify the order use [orderBy] or [orderByList]
  /// when sorting by multiple columns.
  ///
  /// [offset] defines how many items to skip, after which the next one will be picked.
  ///
  /// ```dart
  /// var youngestPerson = await Persons.db.findFirstRow(
  ///   session,
  ///   where: (t) => t.lastName.equals('Jones'),
  ///   orderBy: (t) => t.age,
  /// );
  /// ```
  Future<StudyBookmark?> findFirstRow(
    _is.DatabaseSession session, {
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    int? offset,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    _is.Transaction? transaction,
    _is.LockMode? lockMode,
    _is.LockBehavior? lockBehavior,
  }) async {
    return session.db.findFirstRow<StudyBookmark>(
      where: where?.call(StudyBookmark.t),
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      offset: offset,
      transaction: transaction,
      lockMode: lockMode,
      lockBehavior: lockBehavior,
    );
  }

  /// Finds a single [StudyBookmark] by its [id] or null if no such row exists.
  Future<StudyBookmark?> findById(
    _is.DatabaseSession session,
    int id, {
    _is.Transaction? transaction,
    _is.LockMode? lockMode,
    _is.LockBehavior? lockBehavior,
  }) async {
    return session.db.findById<StudyBookmark>(
      id,
      transaction: transaction,
      lockMode: lockMode,
      lockBehavior: lockBehavior,
    );
  }

  /// Inserts all [StudyBookmark]s in the list and returns the inserted rows.
  ///
  /// The returned [StudyBookmark]s will have their `id` fields set.
  ///
  /// This is an atomic operation, meaning that if one of the rows fails to
  /// insert, none of the rows will be inserted.
  ///
  /// If [ignoreConflicts] is set to `true`, rows that conflict with existing
  /// rows are silently skipped, and only the successfully inserted rows are
  /// returned.
  ///
  /// If [noReturn] is set to `true`, the inserted rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> insert(
    _is.DatabaseSession session,
    List<StudyBookmark> rows, {
    _is.Transaction? transaction,
    bool ignoreConflicts = false,
    bool noReturn = false,
  }) async {
    return session.db.insert<StudyBookmark>(
      rows,
      transaction: transaction,
      ignoreConflicts: ignoreConflicts,
      noReturn: noReturn,
    );
  }

  /// Inserts a single [StudyBookmark] and returns the inserted row.
  ///
  /// The returned [StudyBookmark] will have its `id` field set.
  Future<StudyBookmark> insertRow(
    _is.DatabaseSession session,
    StudyBookmark row, {
    _is.Transaction? transaction,
  }) async {
    return session.db.insertRow<StudyBookmark>(
      row,
      transaction: transaction,
    );
  }

  /// Upserts all [StudyBookmark]s in the list and returns the resulting rows.
  ///
  /// If a row conflicts on the given [conflictColumns], the existing row is
  /// updated with the new values. Otherwise, a new row is inserted.
  ///
  /// If [updateColumns] is provided, only those columns will be updated on
  /// conflict. If null, all non-conflict, non-id columns are updated.
  ///
  /// If [updateWhere] is provided, the update only applies to rows matching the
  /// given expression. Conflicting rows that don't match are skipped and not
  /// returned, so the resulting list may be shorter than [rows].
  ///
  /// The returned [StudyBookmark]s will have their `id` fields set.
  ///
  /// This is an atomic operation, meaning that if one of the rows fails,
  /// none of the rows will be affected.
  ///
  /// If [noReturn] is set to `true`, the resulting rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> upsert(
    _is.DatabaseSession session,
    List<StudyBookmark> rows, {
    required _is.ColumnSelections<StudyBookmarkTable> conflictColumns,
    _is.ColumnSelections<StudyBookmarkTable>? updateColumns,
    _is.WhereExpressionBuilder<StudyBookmarkTable>? updateWhere,
    _is.Transaction? transaction,
    bool noReturn = false,
  }) async {
    return session.db.upsert<StudyBookmark>(
      rows,
      conflictColumns: conflictColumns(StudyBookmark.t),
      updateColumns: updateColumns?.call(StudyBookmark.t),
      updateWhere: updateWhere?.call(StudyBookmark.t),
      transaction: transaction,
      noReturn: noReturn,
    );
  }

  /// Upserts a single [StudyBookmark] and returns the resulting row.
  ///
  /// If the row conflicts on the given [conflictColumns], the existing row is
  /// updated. Otherwise, a new row is inserted.
  ///
  /// If [updateColumns] is provided, only those columns will be updated on
  /// conflict. If null, all non-conflict, non-id columns are updated.
  ///
  /// If [updateWhere] is provided, the update only applies when the existing
  /// row matches the expression. Returns `null` if no row was affected — for
  /// example when [updateWhere] does not match the conflicting row.
  ///
  /// The returned [StudyBookmark] will have its `id` field set.
  Future<StudyBookmark?> upsertRow(
    _is.DatabaseSession session,
    StudyBookmark row, {
    required _is.ColumnSelections<StudyBookmarkTable> conflictColumns,
    _is.ColumnSelections<StudyBookmarkTable>? updateColumns,
    _is.WhereExpressionBuilder<StudyBookmarkTable>? updateWhere,
    _is.Transaction? transaction,
  }) async {
    return session.db.upsertRow<StudyBookmark>(
      row,
      conflictColumns: conflictColumns(StudyBookmark.t),
      updateColumns: updateColumns?.call(StudyBookmark.t),
      updateWhere: updateWhere?.call(StudyBookmark.t),
      transaction: transaction,
    );
  }

  /// Updates all [StudyBookmark]s in the list and returns the updated rows. If
  /// [columns] is provided, only those columns will be updated. Defaults to
  /// all columns.
  /// This is an atomic operation, meaning that if one of the rows fails to
  /// update, none of the rows will be updated.
  ///
  /// If [noReturn] is set to `true`, the updated rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> update(
    _is.DatabaseSession session,
    List<StudyBookmark> rows, {
    _is.ColumnSelections<StudyBookmarkTable>? columns,
    _is.Transaction? transaction,
    bool noReturn = false,
  }) async {
    return session.db.update<StudyBookmark>(
      rows,
      columns: columns?.call(StudyBookmark.t),
      transaction: transaction,
      noReturn: noReturn,
    );
  }

  /// Updates a single [StudyBookmark]. The row needs to have its id set.
  /// Optionally, a list of [columns] can be provided to only update those
  /// columns. Defaults to all columns.
  Future<StudyBookmark> updateRow(
    _is.DatabaseSession session,
    StudyBookmark row, {
    _is.ColumnSelections<StudyBookmarkTable>? columns,
    _is.Transaction? transaction,
  }) async {
    return session.db.updateRow<StudyBookmark>(
      row,
      columns: columns?.call(StudyBookmark.t),
      transaction: transaction,
    );
  }

  /// Updates a single [StudyBookmark] by its [id] with the specified [columnValues].
  /// Returns the updated row or null if no row with the given id exists.
  Future<StudyBookmark?> updateById(
    _is.DatabaseSession session,
    int id, {
    required _is.ColumnValueListBuilder<StudyBookmarkUpdateTable> columnValues,
    _is.Transaction? transaction,
  }) async {
    return session.db.updateById<StudyBookmark>(
      id,
      columnValues: columnValues(StudyBookmark.t.updateTable),
      transaction: transaction,
    );
  }

  /// Updates all [StudyBookmark]s matching the [where] expression with the specified [columnValues].
  /// Returns the list of updated rows.
  ///
  /// If [noReturn] is set to `true`, the updated rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> updateWhere(
    _is.DatabaseSession session, {
    required _is.ColumnValueListBuilder<StudyBookmarkUpdateTable> columnValues,
    required _is.WhereExpressionBuilder<StudyBookmarkTable> where,
    int? limit,
    int? offset,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    _is.Transaction? transaction,
    bool noReturn = false,
  }) async {
    return session.db.updateWhere<StudyBookmark>(
      columnValues: columnValues(StudyBookmark.t.updateTable),
      where: where(StudyBookmark.t),
      limit: limit,
      offset: offset,
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      transaction: transaction,
      noReturn: noReturn,
    );
  }

  /// Deletes all [StudyBookmark]s in the list and returns the deleted rows.
  ///
  /// To specify the order of the returned rows use [orderBy] or [orderByList]
  /// when sorting by multiple columns.
  ///
  /// This is an atomic operation, meaning that if one of the rows fail to
  /// be deleted, none of the rows will be deleted.
  ///
  /// If [noReturn] is set to `true`, the deleted rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> delete(
    _is.DatabaseSession session,
    List<StudyBookmark> rows, {
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    _is.Transaction? transaction,
    bool noReturn = false,
  }) async {
    return session.db.delete<StudyBookmark>(
      rows,
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      transaction: transaction,
      noReturn: noReturn,
    );
  }

  /// Deletes a single [StudyBookmark].
  Future<StudyBookmark> deleteRow(
    _is.DatabaseSession session,
    StudyBookmark row, {
    _is.Transaction? transaction,
  }) async {
    return session.db.deleteRow<StudyBookmark>(
      row,
      transaction: transaction,
    );
  }

  /// Deletes all rows matching the [where] expression.
  ///
  /// To specify the order of the returned rows use [orderBy] or [orderByList]
  /// when sorting by multiple columns.
  ///
  /// If [noReturn] is set to `true`, the deleted rows are not read back from
  /// the database and an empty list is returned. This avoids the overhead of
  /// transferring and deserializing the rows when the result is not needed.
  Future<List<StudyBookmark>> deleteWhere(
    _is.DatabaseSession session, {
    required _is.WhereExpressionBuilder<StudyBookmarkTable> where,
    _is.OrderByBuilder<StudyBookmarkTable>? orderBy,
    _is.OrderByListBuilder<StudyBookmarkTable>? orderByList,
    _is.Transaction? transaction,
    bool noReturn = false,
  }) async {
    return session.db.deleteWhere<StudyBookmark>(
      where: where(StudyBookmark.t),
      orderBy: orderBy?.call(StudyBookmark.t),
      orderByList: orderByList?.call(StudyBookmark.t),
      transaction: transaction,
      noReturn: noReturn,
    );
  }

  /// Counts the number of rows matching the [where] expression. If omitted,
  /// will return the count of all rows in the table.
  Future<int> count(
    _is.DatabaseSession session, {
    _is.WhereExpressionBuilder<StudyBookmarkTable>? where,
    int? limit,
    _is.Transaction? transaction,
  }) async {
    return session.db.count<StudyBookmark>(
      where: where?.call(StudyBookmark.t),
      limit: limit,
      transaction: transaction,
    );
  }

  /// Acquires row-level locks on [StudyBookmark] rows matching the [where] expression.
  Future<void> lockRows(
    _is.DatabaseSession session, {
    required _is.WhereExpressionBuilder<StudyBookmarkTable> where,
    required _is.LockMode lockMode,
    required _is.Transaction transaction,
    _is.LockBehavior lockBehavior = _is.LockBehavior.wait,
  }) async {
    return session.db.lockRows<StudyBookmark>(
      where: where(StudyBookmark.t),
      lockMode: lockMode,
      lockBehavior: lockBehavior,
      transaction: transaction,
    );
  }
}
