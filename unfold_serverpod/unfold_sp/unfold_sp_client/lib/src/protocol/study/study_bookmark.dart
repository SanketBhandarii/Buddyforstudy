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

abstract class StudyBookmark
    implements _isc.SerializableModel, _isc.ProtocolSerialization {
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
      createdAt: _isc.DateTimeJsonExtension.fromJson(
        jsonSerialization['createdAt'],
      ),
    );
  }

  /// The database id, set if the object has been inserted into the
  /// database or if it has been fetched from the database. Otherwise,
  /// the id will be null.
  int? id;

  String bookId;

  int chapter;

  String pageId;

  String title;

  String subject;

  String? note;

  DateTime createdAt;

  /// Returns a shallow copy of this [StudyBookmark]
  /// with some or all fields replaced by the given arguments.
  @_isc.useResult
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

  @override
  String toString() {
    return _isc.SerializationManager.encode(this);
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
  @_isc.useResult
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
