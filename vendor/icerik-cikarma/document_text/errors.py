"""errors.py - why a file could not be read at all. A page that could not be read is no error but a page with a reason (record.py)."""


class DocumentError(RuntimeError):
    """code: for the program that shows the message in its own language; the text itself is English"""
    code = "document_error"


class NeedsPassword(DocumentError):
    """The PDF or Office file opens only with a password (a PDF that only forbids copying is read)"""
    code = "needs_password"


class Protected(DocumentError):
    """A book with copy protection (DRM): its chapters are encrypted for one reader and one program"""
    code = "protected"


class Damaged(DocumentError):
    """Cut off or broken, or not what its name says and nothing else that is read"""
    code = "damaged"


class EmptyFile(DocumentError):
    """0 bytes"""
    code = "empty_file"


class NotDownloaded(DocumentError):
    """In iCloud only: reading it would download it, that is the caller's decision"""
    code = "not_downloaded"


class Unsupported(DocumentError):
    code = "unsupported"


class MissingTool(DocumentError):
    """tools: the programs that are not there: "pdftotext", "pandoc", "ocr", "trafilatura" """
    code = "missing_tool"

    def __init__(self, tools, text=None):
        self.tools = list(tools)
        super().__init__(text or "not installed: " + ", ".join(self.tools))
