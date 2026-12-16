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
import 'package:serverpod_client/serverpod_client.dart' as _isc;

abstract class QuizAttempt
    implements _isc.SerializableModel, _isc.ProtocolSerialization {
  QuizAttempt._({
    this.id,
    required this.experienceId,
    required this.title,
    required this.subject,
    required this.score,
    required this.total,
    required this.createdAt,
  });

  factory QuizAttempt({
    int? id,
    required String experienceId,
    required String title,
    required String subject,
    required int score,
    required int total,
    required DateTime createdAt,
  }) = _QuizAttemptImpl;

  factory QuizAttempt.fromJson(Map<String, dynamic> jsonSerialization) {
    return QuizAttempt(
      id: jsonSerialization['id'] as int?,
      experienceId: jsonSerialization['experienceId'] as String,
      title: jsonSerialization['title'] as String,
      subject: jsonSerialization['subject'] as String,
      score: jsonSerialization['score'] as int,
      total: jsonSerialization['total'] as int,
      createdAt: _isc.DateTimeJsonExtension.fromJson(
        jsonSerialization['createdAt'],
      ),
    );
  }

  /// The database id, set if the object has been inserted into the
  /// database or if it has been fetched from the database. Otherwise,
  /// the id will be null.
  int? id;

  String experienceId;

  String title;

  String subject;

  int score;

  int total;

  DateTime createdAt;

  /// Returns a shallow copy of this [QuizAttempt]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  QuizAttempt copyWith({
    int? id,
    String? experienceId,
    String? title,
    String? subject,
    int? score,
    int? total,
    DateTime? createdAt,
  });
  @override
  Map<String, dynamic> toJson() {
    return {
      '__className__': 'QuizAttempt',
      if (id != null) 'id': id,
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'score': score,
      'total': total,
      'createdAt': createdAt.toJson(),
    };
  }

  @override
  Map<String, dynamic> toJsonForProtocol() {
    return {
      '__className__': 'QuizAttempt',
      if (id != null) 'id': id,
      'experienceId': experienceId,
      'title': title,
      'subject': subject,
      'score': score,
      'total': total,
      'createdAt': createdAt.toJson(),
    };
  }

  @override
  String toString() {
    return _isc.SerializationManager.encode(this);
  }
}

class _Undefined {}

class _QuizAttemptImpl extends QuizAttempt {
  _QuizAttemptImpl({
    int? id,
    required String experienceId,
    required String title,
    required String subject,
    required int score,
    required int total,
    required DateTime createdAt,
  }) : super._(
         id: id,
         experienceId: experienceId,
         title: title,
         subject: subject,
         score: score,
         total: total,
         createdAt: createdAt,
       );

  /// Returns a shallow copy of this [QuizAttempt]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
  @override
  QuizAttempt copyWith({
    Object? id = _Undefined,
    String? experienceId,
    String? title,
    String? subject,
    int? score,
    int? total,
    DateTime? createdAt,
  }) {
    return QuizAttempt(
      id: id is int? ? id : this.id,
      experienceId: experienceId ?? this.experienceId,
      title: title ?? this.title,
      subject: subject ?? this.subject,
      score: score ?? this.score,
      total: total ?? this.total,
      createdAt: createdAt ?? this.createdAt,
    );
  }
}
