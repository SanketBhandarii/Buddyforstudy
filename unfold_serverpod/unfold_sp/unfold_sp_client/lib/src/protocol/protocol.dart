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
import 'package:serverpod_client/serverpod_client.dart' as _isc;
import 'package:unfold_sp_client/src/protocol/study/quiz_attempt.dart'
    as _ijrqirr2;
import 'package:unfold_sp_client/src/protocol/study/saved_scan.dart'
    as _i09yd285;
import 'package:unfold_sp_client/src/protocol/study/study_bookmark.dart'
    as _irni8sx1;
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
export 'client.dart';

class Protocol extends _isc.SerializationManager
    implements _isc.ProtocolDeserializationProvider {
  Protocol._();

  factory Protocol() => _instance;

  static final Protocol _instance = Protocol._();

  @override
  _isc.ProtocolDeserialization get deserializationMetadata =>
      _isc.ProtocolDeserialization.cached(
        this,
        types: const [
          _isc.getType<_izw8z7ou.Greeting>,
          _isc.getType<_ib28lf9i.QuizAttempt>,
          _isc.getType<_in4jpg9x.SavedScan>,
          _isc.getType<_iarjeben.StudyBookmark>,
          _isc.getType<_iymwmtnt.StudySummary>,
          _isc.getType<_izw8z7ou.Greeting?>,
          _isc.getType<_ib28lf9i.QuizAttempt?>,
          _isc.getType<_in4jpg9x.SavedScan?>,
          _isc.getType<_iarjeben.StudyBookmark?>,
          _isc.getType<_iymwmtnt.StudySummary?>,
          _isc.getType<List<_irni8sx1.StudyBookmark>>,
          _isc.getType<List<_ijrqirr2.QuizAttempt>>,
          _isc.getType<List<_i09yd285.SavedScan>>,
        ],
        modules: const [],
        classNames: const [
          'Greeting',
          'QuizAttempt',
          'SavedScan',
          'StudyBookmark',
          'StudySummary',
        ],
      );

  static String? getClassNameFromObjectJson(dynamic data) =>
      _isc.ProtocolDeserialization.readClassName(data);

  @override
  T deserialize<T>(
    dynamic data, [
    Type? t,
  ]) {
    t ??= T;
    final rawDataClassName = _isc.ProtocolDeserialization.readClassName(data);
    final dataClassName = rawDataClassName;
    if (dataClassName != null && dataClassName != getClassNameForType(t)) {
      try {
        return deserializeByClassName({
          'className': dataClassName,
          'data': data,
        });
      } on _isc.DeserializationClassNameNotFoundException catch (_) {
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
    if (t == _isc.getType<_izw8z7ou.Greeting?>()) {
      return (data != null ? _izw8z7ou.Greeting.fromJson(data) : null) as T;
    }
    if (t == _isc.getType<_ib28lf9i.QuizAttempt?>()) {
      return (data != null ? _ib28lf9i.QuizAttempt.fromJson(data) : null) as T;
    }
    if (t == _isc.getType<_in4jpg9x.SavedScan?>()) {
      return (data != null ? _in4jpg9x.SavedScan.fromJson(data) : null) as T;
    }
    if (t == _isc.getType<_iarjeben.StudyBookmark?>()) {
      return (data != null ? _iarjeben.StudyBookmark.fromJson(data) : null)
          as T;
    }
    if (t == _isc.getType<_iymwmtnt.StudySummary?>()) {
      return (data != null ? _iymwmtnt.StudySummary.fromJson(data) : null) as T;
    }
    if (t == List<_irni8sx1.StudyBookmark>) {
      return (data as List)
              .map((e) => deserialize<_irni8sx1.StudyBookmark>(e))
              .toList()
          as T;
    }
    if (t == List<_ijrqirr2.QuizAttempt>) {
      return (data as List)
              .map((e) => deserialize<_ijrqirr2.QuizAttempt>(e))
              .toList()
          as T;
    }
    if (t == List<_i09yd285.SavedScan>) {
      return (data as List)
              .map((e) => deserialize<_i09yd285.SavedScan>(e))
              .toList()
          as T;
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
    return super.deserializeByClassName(data);
  }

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
    throw Exception('Unsupported record type ${record.runtimeType}');
  }
}
