"""Moderate public display names locally."""
import re
import unicodedata

from badwords import Options, ProfanityFilter


_display_name_filter = ProfanityFilter()
_display_name_filter.init(options=Options(
    split_on_punctuation=True, collapse_repeats=True, leetspeak=True,
))

# Common insults in languages outside the packaged dictionaries.
_display_name_filter.add_words([
    'شرموطة', 'قحبة', 'كس امك',
    '他妈的', '傻逼', '婊子', '操你妈',
    'चूतिया', 'मादरचोद', 'बहनचोद',
    'מניאק', 'בן זונה',
    'địt mẹ', 'đụ má', 'con đĩ',
    'putang ina', 'tangina',
])


_PORTUGUESE_OFFENSIVE_PHRASE = re.compile(r'(?<!\w)(?:meu[\W_]+pau|senta[\W_]+no[\W_]+pau)(?!\w)')


def has_offensive_name(name: str) -> bool:
    # Remove invisible format characters so they cannot split a word.
    comparable = ''.join(char for char in name if unicodedata.category(char) != 'Cf')
    latin = ''.join(char for char in unicodedata.normalize('NFKD', comparable.casefold())
                    if not unicodedata.combining(char))
    if _PORTUGUESE_OFFENSIVE_PHRASE.search(latin):
        return True

    # These terms also occur in given names and surnames.
    known_names = {'pinto', 'dick', 'dyke', 'pau'} if len(comparable.split()) > 1 else set()
    # Omit optional Arabic vowel marks and elongation before matching.
    comparable = re.sub(r'[\u0640\u064b-\u065f\u0670]', '', comparable)
    return any(match.word.casefold() not in known_names for match in _display_name_filter.find(comparable))
