/* AUTOMATICALLY GENERATED CODE DO NOT MODIFY */
/*   To generate run: "serverpod generate"    */

// ignore_for_file: implementation_imports
// ignore_for_file: library_private_types_in_public_api
// ignore_for_file: non_constant_identifier_names
// ignore_for_file: public_member_api_docs
// ignore_for_file: type_literal_in_constant_pattern
// ignore_for_file: use_super_parameters
// ignore_for_file: invalid_use_of_internal_member
// ignore_for_file: dead_code, unnecessary_type_check

// ignore_for_file: no_leading_underscores_for_library_prefixes
import 'package:serverpod/protocol.dart' as _isp;
import 'package:serverpod/serverpod.dart' as _is;
import 'package:unfold_sp_server/src/generated/study/quiz_attempt.dart'
    as _ixeh7ty5;
import 'package:unfold_sp_server/src/generated/study/saved_scan.dart'
    as _iug51mzi;
import 'package:unfold_sp_server/src/generated/study/study_bookmark.dart'
    as _ihq2ox3a;
import 'greetings/greeting.dart' as _izw8z7ou;
import 'study/quiz_attempt.dart' as _ib28lf9i;
import 'study/saved_scan.dart' as _in4jpg9x;
import 'study/study_bookmark.dart' as _iarjeben;
import 'study/study_summary.dart' as _iymwmtnt;
export 'greetings/greeting.dart';
export 'study/quiz_attempt.dart';
export 'study/saved_scan.dart';
export 'study/study_bookmark.dart';
export 'study/study_summary.dart';

class Protocol extends _is.DatabaseSerializationManager
    implements _is.DatabaseProtocolDeserializationProvider {
  Protocol._();

  factory Protocol() => _instance;

  static final Protocol _instance = Protocol._();

  @override
  _is.ProtocolDeserialization get deserializationMetadata =>
      _is.ProtocolDeserialization.cached(
        this,
        types: const [
          _is.getType<_izw8z7ou.Greeting>,
          _is.getType<_ib28lf9i.QuizAttempt>,
          _is.getType<_in4jpg9x.SavedScan>,
          _is.getType<_iarjeben.StudyBookmark>,
          _is.getType<_iymwmtnt.StudySummary>,
          _is.getType<_izw8z7ou.Greeting?>,
          _is.getType<_ib28lf9i.QuizAttempt?>,
          _is.getType<_in4jpg9x.SavedScan?>,
          _is.getType<_iarjeben.StudyBookmark?>,
          _is.getType<_iymwmtnt.StudySummary?>,
          _is.getType<List<_ihq2ox3a.StudyBookmark>>,
          _is.getType<List<_ixeh7ty5.QuizAttempt>>,
          _is.getType<List<_iug51mzi.SavedScan>>,
        ],
        modules: const [_isp.Protocol.new],
        classNames: const [
          'Greeting',
          'QuizAttempt',
          'SavedScan',
          'StudyBookmark',
          'StudySummary',
        ],
      );

  static List<_isp.TableDefinition> get targetTableDefinitions => [
    ..._ownTableDefinitions,
    ..._isp.Protocol.targetTableDefinitions,
  ];

  static List<_isp.TableDefinition> get _ownTableDefinitions => [
    _isp.TableDefinition(
      name: 'quiz_attempt',
      dartName: 'QuizAttempt',
      schema: 'public',
      module: 'unfold_sp',
      columns: [
        _isp.ColumnDefinition(
          name: 'id',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int?',
          columnDefault: 'serial',
        ),
        _isp.ColumnDefinition(
          name: 'experienceId',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'title',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'subject',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'score',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int',
        ),
        _isp.ColumnDefinition(
          name: 'total',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int',
        ),
        _isp.ColumnDefinition(
          name: 'createdAt',
          columnType: _isp.ColumnType.timestampWithoutTimeZone,
          isNullable: false,
          dartType: 'DateTime',
        ),
      ],
      foreignKeys: [],
      indexes: [
        _isp.IndexDefinition(
          indexName: 'quiz_attempt_exp_idx',
          tableSpace: null,
          elements: [
            _isp.IndexElementDefinition(
              type: _isp.IndexElementDefinitionType.column,
              definition: 'experienceId',
            ),
          ],
          type: 'btree',
          isUnique: false,
          isPrimary: false,
        ),
      ],
      managed: true,
    ),
    _isp.TableDefinition(
      name: 'saved_scan',
      dartName: 'SavedScan',
      schema: 'public',
      module: 'unfold_sp',
      columns: [
        _isp.ColumnDefinition(
          name: 'id',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int?',
          columnDefault: 'serial',
        ),
        _isp.ColumnDefinition(
          name: 'experienceId',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'title',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'subject',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'storagePath',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'mimeType',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'createdAt',
          columnType: _isp.ColumnType.timestampWithoutTimeZone,
          isNullable: false,
          dartType: 'DateTime',
        ),
      ],
      foreignKeys: [],
      indexes: [
        _isp.IndexDefinition(
          indexName: 'saved_scan_exp_idx',
          tableSpace: null,
          elements: [
            _isp.IndexElementDefinition(
              type: _isp.IndexElementDefinitionType.column,
              definition: 'experienceId',
            ),
          ],
          type: 'btree',
          isUnique: false,
          isPrimary: false,
        ),
      ],
      managed: true,
    ),
    _isp.TableDefinition(
      name: 'study_bookmark',
      dartName: 'StudyBookmark',
      schema: 'public',
      module: 'unfold_sp',
      columns: [
        _isp.ColumnDefinition(
          name: 'id',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int?',
          columnDefault: 'serial',
        ),
        _isp.ColumnDefinition(
          name: 'bookId',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'chapter',
          columnType: _isp.ColumnType.bigint,
          isNullable: false,
          dartType: 'int',
        ),
        _isp.ColumnDefinition(
          name: 'pageId',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'title',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'subject',
          columnType: _isp.ColumnType.text,
          isNullable: false,
          dartType: 'String',
        ),
        _isp.ColumnDefinition(
          name: 'note',
          columnType: _isp.ColumnType.text,
          isNullable: true,
          dartType: 'String?',
        ),
        _isp.ColumnDefinition(
          name: 'createdAt',
          columnType: _isp.ColumnType.timestampWithoutTimeZone,
          isNullable: false,
          dartType: 'DateTime',
        ),
      ],
      foreignKeys: [],
      indexes: [
        _isp.IndexDefinition(
          indexName: 'study_bookmark_page_idx',
          tableSpace: null,
          elements: [
            _isp.IndexElementDefinition(
              type: _isp.IndexElementDefinitionType.column,
              definition: 'pageId',
            ),
          ],
          type: 'btree',
          isUnique: false,
          isPrimary: false,
        ),
      ],
      managed: true,
    ),
  ];

  static String? getClassNameFromObjectJson(dynamic data) =>
      _is.ProtocolDeserialization.readClassName(data);

  @override
  T deserialize<T>(
    dynamic data, [
    Type? t,
  ]) {
    t ??= T;
    final rawDataClassName = _is.ProtocolDeserialization.readClassName(data);
    final dataClassName = rawDataClassName;
    if (dataClassName != null && dataClassName != getClassNameForType(t)) {
      try {
        return deserializeByClassName({
          'className': dataClassName,
          'data': data,
        });
      } on _is.DeserializationClassNameNotFoundException catch (_) {
        // If the className is not recognized (e.g., older client receiving
        // data with a new subtype), fall back to deserializing without the
        // className, using the expected type T.
      }
    }

    if (t == _izw8z7ou.Greeting) {
      return _izw8z7ou.Greeting.fromJson(data) as T;
    }
    if (t == _ib28lf9i.QuizAttempt) {
      return _ib28lf9i.QuizAttempt.fromJson(data) as T;
    }
    if (t == _in4jpg9x.SavedScan) {
      return _in4jpg9x.SavedScan.fromJson(data) as T;
    }
    if (t == _iarjeben.StudyBookmark) {
      return _iarjeben.StudyBookmark.fromJson(data) as T;
    }
    if (t == _iymwmtnt.StudySummary) {
      return _iymwmtnt.StudySummary.fromJson(data) as T;
    }
    if (t == _is.getType<_izw8z7ou.Greeting?>()) {
      return (data != null ? _izw8z7ou.Greeting.fromJson(data) : null) as T;
    }
    if (t == _is.getType<_ib28lf9i.QuizAttempt?>()) {
      return (data != null ? _ib28lf9i.QuizAttempt.fromJson(data) : null) as T;
    }
    if (t == _is.getType<_in4jpg9x.SavedScan?>()) {
      return (data != null ? _in4jpg9x.SavedScan.fromJson(data) : null) as T;
    }
    if (t == _is.getType<_iarjeben.StudyBookmark?>()) {
      return (data != null ? _iarjeben.StudyBookmark.fromJson(data) : null)
          as T;
    }
    if (t == _is.getType<_iymwmtnt.StudySummary?>()) {
      return (data != null ? _iymwmtnt.StudySummary.fromJson(data) : null) as T;
    }
    if (t == List<_ihq2ox3a.StudyBookmark>) {
      return (data as List)
              .map((e) => deserialize<_ihq2ox3a.StudyBookmark>(e))
              .toList()
          as T;
    }
    if (t == List<_ixeh7ty5.QuizAttempt>) {
      return (data as List)
              .map((e) => deserialize<_ixeh7ty5.QuizAttempt>(e))
              .toList()
          as T;
    }
    if (t == List<_iug51mzi.SavedScan>) {
      return (data as List)
              .map((e) => deserialize<_iug51mzi.SavedScan>(e))
              .toList()
          as T;
    }
    final modules = deserializationMetadata.modulesForDeserialization(
      t,
      className: rawDataClassName,
    );
    for (final module in modules) {
      try {
        return module.deserialize<T>(data, t);
      } on _is.DeserializationTypeNotFoundException catch (_) {}
    }

    return super.deserialize<T>(data, t);
  }

  static String? getClassNameForType(Type type) {
    return switch (type) {
      _izw8z7ou.Greeting => 'Greeting',
      _ib28lf9i.QuizAttempt => 'QuizAttempt',
      _in4jpg9x.SavedScan => 'SavedScan',
      _iarjeben.StudyBookmark => 'StudyBookmark',
      _iymwmtnt.StudySummary => 'StudySummary',
      _ => null,
    };
  }

  @override
  String? getClassNameForObject(Object? data) {
    String? className = super.getClassNameForObject(data);
    if (className != null) return className;

    if (data is Map<String, dynamic> && data['__className__'] is String) {
      return (data['__className__'] as String).replaceFirst('unfold_sp.', '');
    }

    switch (data) {
      case _izw8z7ou.Greeting():
        return 'Greeting';
      case _ib28lf9i.QuizAttempt():
        return 'QuizAttempt';
      case _in4jpg9x.SavedScan():
        return 'SavedScan';
      case _iarjeben.StudyBookmark():
        return 'StudyBookmark';
      case _iymwmtnt.StudySummary():
        return 'StudySummary';
    }
    className = _isp.Protocol().getClassNameForObject(data);
    if (className != null) {
      return className.contains('.') ? className : 'serverpod.$className';
    }
    return null;
  }

  @override
  dynamic deserializeByClassName(Map<String, dynamic> data) {
    var dataClassName = data['className'];
    if (dataClassName is! String) {
      return super.deserializeByClassName(data);
    }
    if (dataClassName == 'Greeting') {
      return deserialize<_izw8z7ou.Greeting>(data['data']);
    }
    if (dataClassName == 'QuizAttempt') {
      return deserialize<_ib28lf9i.QuizAttempt>(data['data']);
    }
    if (dataClassName == 'SavedScan') {
      return deserialize<_in4jpg9x.SavedScan>(data['data']);
    }
    if (dataClassName == 'StudyBookmark') {
      return deserialize<_iarjeben.StudyBookmark>(data['data']);
    }
    if (dataClassName == 'StudySummary') {
      return deserialize<_iymwmtnt.StudySummary>(data['data']);
    }
    if (dataClassName.startsWith('serverpod.')) {
      return _isp.Protocol().deserializeByClassName({
        ...data,
        'className': dataClassName.substring(10),
      });
    }
    return super.deserializeByClassName(data);
  }

  @override
  _is.Table? getTableForType(Type t) {
    {
      var table = _isp.Protocol().getTableForType(t);
      if (table != null) {
        return table;
      }
    }
    switch (t) {
      case _ib28lf9i.QuizAttempt:
        return _ib28lf9i.QuizAttempt.t;
      case _in4jpg9x.SavedScan:
        return _in4jpg9x.SavedScan.t;
      case _iarjeben.StudyBookmark:
        return _iarjeben.StudyBookmark.t;
    }
    return null;
  }

  @override
  List<_isp.TableDefinition> getTargetTableDefinitions() =>
      targetTableDefinitions;

  @override
  List<_isp.TableDefinition> getOwnTableDefinitions() => _ownTableDefinitions;

  @override
  String getModuleName() => 'unfold_sp';

  /// Maps any `Record`s known to this [Protocol] to their JSON representation
  ///
  /// Throws in case the record type is not known.
  ///
  /// This method will return `null` (only) for `null` inputs.
  Map<String, dynamic>? mapRecordToJson(Record? record) {
    if (record == null) {
      return null;
    }
    try {
      return _isp.Protocol().mapRecordToJson(record);
    } catch (_) {}
    throw Exception('Unsupported record type ${record.runtimeType}');
  }
}
