
Private Sub btnCreate_Click()
    On Error GoTo ErrHandler
    
    Dim doc As Document
    Dim pg As Page
    Dim layer As layer
    Dim rect1 As Shape, rect2 As Shape
    Dim txt1 As Shape, txt2 As Shape
    Dim oldUnit As Long
    Dim W1 As Double, H1 As Double
    Dim W2 As Double, h2 As Double
    Dim leftX As Double, topY As Double, rightX As Double, bottomY As Double
    Dim tw As Double, th As Double
    Dim comboText As String
    Dim statusText As String
    Dim cC As Integer, cM As Integer, cY As Integer, cK As Integer
    
  ' ----- Ki?m tra tru?c khi t?o template -----
    If Not CheckTemplateReady() Then Exit Sub
    
    ' --- Ph?n t?o template b?t d?u ? dây ---
    ' (Gi? nguyên toàn b? code t?o rect1, txt1 ... rectSoTru, txtSoTru)
    
    If cbHopDen.value = True Then
        cC = 0: cM = 100: cY = 100: cK = 0   ' màu H?p dèn
    Else
        cC = 100: cM = 78: cY = 0: cK = 0    ' màu Hiflex
    End If

    ' ----- Ki?m tra selection -----
' ----- Ki?m tra selection -----
If ActiveSelectionRange Is Nothing Or ActiveSelectionRange.shapes.Count = 0 Then
    MsgBox "Vui lòng ch?n 1 object!", vbExclamation
    Exit Sub
End If


' ----- Luu object du?c ch?n vào bi?n -----
Dim selectedShape As Shape
Set selectedShape = ActiveSelectionRange.shapes(1)  ' object g?c du?c ch?n tru?c khi b?m button

' ----- Luu luôn kích thu?c -----
Dim widthM As Double, heightM As Double
widthM = Round(selectedShape.SizeWidth * 25.4 / 100, 2)  ' mm ? m
heightM = Round(selectedShape.SizeHeight * 25.4 / 100, 2)

    ' Ki?m tra cbsr có ch?n chua
    If Trim(Me.cbsr.Text) = "" Then
    MsgBox "? Hãy nh?p n?i dung SR tru?c!", vbExclamation
    Exit Sub
End If
comboText = Me.cbsr.Text

    
    Set doc = ActiveDocument
    Set pg = doc.ActivePage
    Set layer = pg.ActiveLayer
    
    oldUnit = doc.unit
    doc.unit = cdrMillimeter
    
    ' ======= Shape 1 (SR) =======
    W1 = 21.25: H1 = 13.33
    
       ' --- Dùng object dang ch?n làm chu?n ---
    leftX = selectedShape.leftX      ' canh trái theo object ch?n
    topY = selectedShape.topY + 2 * 13.33 + 5   ' cách top object 31.66 mm
    rightX = leftX + W1
    bottomY = topY - H1
    
    Set rect1 = layer.CreateRectangle(leftX, topY, rightX, bottomY)
    rect1.Fill.UniformColor.CMYKAssign cC, cM, cY, cK
    rect1.Outline.width = 0
    
    Set txt1 = layer.CreateArtisticText(0, 0, "SR", , , "Arial", 24)
    On Error Resume Next
    txt1.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    txt1.Fill.UniformColor.RGBAssign 255, 255, 255
    
    tw = txt1.SizeWidth: th = txt1.SizeHeight
    txt1.leftX = leftX + (W1 - tw) / 2
    txt1.topY = topY - (H1 - th) / 2
    
    ' ======= Shape 2 (bên ph?i) =======
    W2 = 95.47: h2 = 13.33
    
    leftX = rightX
    rightX = leftX + W2
    bottomY = topY - h2
    
    Set rect2 = layer.CreateRectangle(leftX, topY, rightX, bottomY)

    ' Fill: không n?n
    rect2.Fill.ApplyNoFill
    
    ' Outline xanh C100 M78 Y0 K0, dày 0.3mm, inside
    rect2.Outline.Color.CMYKAssign cC, cM, cY, cK
    rect2.Outline.width = 0.3
    rect2.Outline.Justification = cdrOutlineJustificationInside
    


    Set txt2 = layer.CreateArtisticText(0, 0, comboText, , , "Arial", 21) ' text tên sr
    On Error Resume Next
    txt2.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    If Not txt2 Is Nothing Then
    Dim t As Text
    Set t = txt2.Text
    ' artistic text thu?ng có 1 paragraph -> set Bold cho paragraph th? 1
    t.Story.Paragraphs.Item(1).Bold = True
    txt2.Fill.UniformColor.RGBAssign 0, 0, 0
    txt2.Outline.SetNoOutline
End If

    
    tw = txt2.SizeWidth: th = txt2.SizeHeight
    txt2.leftX = leftX + (W2 - tw) / 2
    txt2.topY = topY - (h2 - th) / 2
    
    ' ======= Shape 3 (SS) =======
    Dim W3 As Double, H3 As Double
    W3 = 17.93: H3 = 13.33
    
    leftX = rightX
    rightX = leftX + W3
    bottomY = topY - H3
    
    Dim rect3 As Shape, txt3 As Shape
    Set rect3 = layer.CreateRectangle(leftX, topY, rightX, bottomY)
    rect3.Fill.UniformColor.CMYKAssign cC, cM, cY, cK
    rect3.Outline.SetNoOutline
    
    Set txt3 = layer.CreateArtisticText(0, 0, "SS", , , "Arial", 24)
    On Error Resume Next
    txt3.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    txt3.Fill.UniformColor.RGBAssign 255, 255, 255
    txt3.Outline.SetNoOutline
    
    
    tw = txt3.SizeWidth: th = txt3.SizeHeight
    txt3.leftX = leftX + (W3 - tw) / 2
    txt3.topY = topY - (H3 - th) / 2
    
    ' ======= Shape 4 (cbss) =======
    Dim W4 As Double, H4 As Double
    W4 = 95.47: H4 = 13.33
    
    leftX = rightX
    rightX = leftX + W4
    bottomY = topY - H4
    
    Dim rect4 As Shape, txt4 As Shape
    Set rect4 = layer.CreateRectangle(leftX, topY, rightX, bottomY)
    rect4.Fill.ApplyNoFill
    rect4.Outline.Color.CMYKAssign cC, cM, cY, cK
    rect4.Outline.width = 0.3
    rect4.Outline.Justification = cdrOutlineJustificationInside
    
    
    
    Set txt4 = layer.CreateArtisticText(0, 0, Me.cbss.value, , , "Arial", 21) ' text tên ss
    On Error Resume Next
    txt4.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
   If Not txt4 Is Nothing Then
    txt4.Fill.UniformColor.RGBAssign 0, 0, 0
    txt4.Outline.SetNoOutline
    txt4.Text.Story.Paragraphs.Item(1).Bold = True   ' s?a dúng ch? bold
End If
    
    tw = txt4.SizeWidth: th = txt4.SizeHeight
    txt4.leftX = leftX + (W4 - tw) / 2
    txt4.topY = topY - (H4 - th) / 2
    ' ======= Shape 5 (Ghi chú) =======
    Dim W5 As Double, H5 As Double
    W5 = 40: H5 = 13.33
    
    leftX = rightX
    rightX = leftX + W5
    bottomY = topY - H5
    
    Dim rect5 As Shape, txt5 As Shape
    Set rect5 = layer.CreateRectangle(leftX, topY, rightX, bottomY)
    rect5.Fill.UniformColor.CMYKAssign cC, cM, cY, cK
    rect5.Outline.SetNoOutline
    
    Set txt5 = layer.CreateArtisticText(0, 0, "Ghi chú", , , "Arial", 24)
    On Error Resume Next
    txt5.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    txt5.Fill.UniformColor.RGBAssign 255, 255, 255
    txt5.Outline.SetNoOutline
    
    tw = txt5.SizeWidth: th = txt5.SizeHeight
    txt5.leftX = leftX + (W5 - tw) / 2
    txt5.topY = topY - (H5 - th) / 2
    
    ' ======= Shape 6 (ô nh?p ghi chú) =======
    Dim W6 As Double, H6 As Double
    W6 = 129.9: H6 = 13.33
    
    leftX = rightX
    rightX = leftX + W6
    bottomY = topY - H6
    
    Dim rect6 As Shape, txt6 As Shape
    Set rect6 = layer.CreateRectangle(leftX, topY, rightX, bottomY)
    rect6.Fill.ApplyNoFill
    rect6.Outline.Color.CMYKAssign cC, cM, cY, cK
    rect6.Outline.width = 0.3
    rect6.Outline.Justification = cdrOutlineJustificationInside
    
     Dim noteText As String
    
    ' --- L?y n?i dung TextBox, n?u tr?ng thì "Không có" ---
    If Me.txtNote.Text = "" Then
        noteText = "Không có"
    Else
        noteText = Me.txtNote.Text
    End If
    
    ' --- T?o ArtisticText v?i noteText ---
    Set txt6 = layer.CreateArtisticText(0, 0, noteText, , , "Arial", 21)
    On Error Resume Next
    txt6.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    txt6.Fill.UniformColor.RGBAssign 0, 0, 0
    txt6.Outline.SetNoOutline
    
    tw = txt6.SizeWidth: th = txt6.SizeHeight
    txt6.leftX = leftX + (W6 - tw) / 2
    txt6.topY = topY - (H6 - th) / 2




    ' ----- T?O "Tên Outlet:" NGAY DU?I rect1 (SR) -----
    Dim rectOutlet As Shape, txtOutlet As Shape
    Dim gapO As Double
    Dim Wout As Double, Hout As Double
    Dim leftO As Double, topO As Double, rightO As Double, bottomO As Double
    Dim twO As Double, thO As Double
    
    ' Kho?ng cách gi?a 2 ô (mm). =0 thì ch?m sát, >0 t?o kho?ng cách
    gapO = 0
    
    ' Kích thu?c yêu c?u (mm)
    Wout = 46.67
    Hout = 13.33
    
    ' Dùng rect1 làm m?c (rect1 là ô SR b?n dã t?o tru?c dó)
    leftO = rect1.leftX
    topO = rect1.bottomY - gapO           ' top c?a ô m?i = bottom c?a rect1 - gap
    rightO = leftO + Wout
    bottomO = topO - Hout
    
    ' V? rectangle gi?ng SR (fill xanh CMYK), không outline
    Set rectOutlet = layer.CreateRectangle(leftO, topO, rightO, bottomO)
    rectOutlet.Fill.UniformColor.CMYKAssign cC, cM, cY, cK
    rectOutlet.Outline.width = 0
    
    ' T?o text "Tên Outlet:" v?i font Arial, c? g?ng b?t Bold (n?u phiên b?n ko h? tr? s? b? qua)
    Set txtOutlet = layer.CreateArtisticText(0, 0, "Tên Outlet:", , , "Arial", 24)
    On Error Resume Next
    txtOutlet.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
    
    On Error Resume Next
    txtOutlet.Text.Story.Font = "Arial"
    txtOutlet.Text.Story.Bold = True   ' n?u không h? tr? thì s? b? qua
    On Error GoTo ErrHandler
    
    ' Màu ch? tr?ng, xóa outline ch?
    txtOutlet.Fill.UniformColor.RGBAssign 255, 255, 255
    txtOutlet.Outline.width = 0
    
    ' Can gi?a text trong ô b?ng toán h?c (không dùng enum d? tránh l?i phiên b?n)
    twO = txtOutlet.SizeWidth
    thO = txtOutlet.SizeHeight
    
    If twO <= 0 Or thO <= 0 Then
        txtOutlet.Size = 10
        twO = txtOutlet.SizeWidth
        thO = txtOutlet.SizeHeight
    End If
    
    txtOutlet.leftX = leftO + (Wout - twO) / 2
    txtOutlet.topY = topO - (Hout - thO) / 2
    ' ----- xong -----

' ----- T?o ô nh?p n?i dung Outlet ngay bên ph?i "Tên Outlet:" -----
Dim rectOutletInput As Shape, txtOutletInput As Shape
Dim gapInput As Double
Dim WInput As Double, HInput As Double
Dim leftI As Double, topI As Double, rightI As Double, bottomI As Double
Dim twI As Double, thI As Double

gapInput = 0         ' Kho?ng cách gi?a label và ô input (mm)
WInput = 93.33      ' Chi?u r?ng ô input
HInput = 13.33       ' Chi?u cao ô input

' T?a d?: bên ph?i rectOutlet
leftI = rectOutlet.rightX + gapInput
topI = rectOutlet.topY
rightI = leftI + WInput
bottomI = topI - HInput

' Rectangle ô input (khung, không fill, có vi?n)
Set rectOutletInput = layer.CreateRectangle(leftI, topI, rightI, bottomI)
rectOutletInput.Fill.ApplyNoFill
rectOutletInput.Outline.Color.CMYKAssign cC, cM, cY, cK
rectOutletInput.Outline.width = 0.3
rectOutletInput.Outline.Justification = cdrOutlineJustificationInside

' T?o text box cho n?i dung nh?p t? form (Me.txtOutlet)
If Trim(Me.txtOutlet.Text) = "" Then
    MsgBox "? Hãy nh?p tên Outlet tru?c!", vbExclamation
    Exit Sub
End If

' T?o text box cho n?i dung nh?p t? form, in hoa và bold
Dim txtValue As String
txtValue = UCase(Trim(Me.txtOutlet.Text))   ' chuy?n t?t c? ch? thành in hoa

Set txtOutletInput = layer.CreateArtisticText(0, 0, txtValue, , , "Arial", 21)
    On Error Resume Next
    txtOutletInput.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler

On Error Resume Next
txtOutletInput.Text.Story.Bold = True      ' bold, n?u phiên b?n không h? tr? thì b? qua
On Error GoTo ErrHandler

txtOutletInput.Fill.UniformColor.RGBAssign 0, 0, 0
txtOutletInput.Outline.SetNoOutline

' Can gi?a text trong rectangle
twI = txtOutletInput.SizeWidth
thI = txtOutletInput.SizeHeight
txtOutletInput.leftX = leftI + (WInput - twI) / 2
txtOutletInput.topY = topI - (HInput - thI) / 2

' -- Luu l?i n?i dung txtOutlet d? tái s? d?ng (cmdReload)
On Error Resume Next
Call SaveLastOutlet(Trim(Me.txtOutlet.Text))
On Error GoTo ErrHandler

' ----- T?o ô hi?n th? kích thu?c selection object -----
Dim rectSize As Shape, txtSize As Shape
Dim gapSize As Double
Dim WSize As Double, HSize As Double
Dim leftS As Double, topS As Double, rightS As Double, bottomS As Double
Dim twS As Double, thS As Double

gapSize = 0      ' kho?ng cách gi?a ô Outlet và ô Size

' Kích thu?c ô (c? d?nh)
WSize = 120      ' b?n có th? di?u ch?nh
HSize = 13.33

' T?a d? bên ph?i ô Outlet input
leftS = rectOutletInput.rightX + gapSize
topS = rectOutletInput.topY
rightS = leftS + WSize
bottomS = topS - HSize

' ----- T?o rectangle ô hi?n th? kích thu?c -----
Set rectSize = layer.CreateRectangle(leftS, topS, rightS, bottomS)
rectSize.Fill.ApplyNoFill
rectSize.Outline.Color.CMYKAssign cC, cM, cY, cK
rectSize.Outline.width = 0.3
rectSize.Outline.Justification = cdrOutlineJustificationInside

' ----- T?o text hi?n th? kích thu?c -----
Dim sizeText As String
sizeText = "Ngang(W): " & widthM & "m x Cao(H): " & heightM & "m"

Set txtSize = layer.CreateArtisticText(0, 0, sizeText, , , "Arial", 21)
    On Error Resume Next
    txtSize.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
txtSize.Fill.UniformColor.RGBAssign 0, 0, 0
txtSize.Outline.SetNoOutline

' Bold text
On Error Resume Next
txtSize.Text.Story.Bold = False
On Error GoTo ErrHandler

' Can gi?a text trong rectangle
twS = txtSize.SizeWidth
thS = txtSize.SizeHeight
txtSize.leftX = leftS + (WSize - twS) / 2
txtSize.topY = topS - (HSize - thS) / 2 - 0.5
' ----- L?y layer hi?n t?i -----
Set layer = ActivePage.ActiveLayer

' ----- N?i dung t? checkbox -----
Dim actionText As String

If cblm.value = True Then
    ' "Làm m?i" ? L + à + m + space + m + ? + i
    actionText = "L" & ChrW(&HE0) & "m " & "m" & ChrW(&H1EDB) & "i"
ElseIf cbtb.value = True Then
    ' "Thay b?t" ? T + h + a + y + space + b + ? + t
    actionText = "Thay b" & ChrW(&H1EA1) & "t"
Else
    MsgBox "? Vui lòng ch?n 1 checkbox!", vbExclamation
    Exit Sub
End If


' ----- T?o rectangle bên ph?i ô Size -----
Dim rectAction As Shape
Dim WAction As Double, HAction As Double
Dim leftA As Double, topA As Double, rightA As Double, bottomA As Double
Dim gapA As Double

gapA = 0
WAction = 46.67
HAction = HSize ' b?ng ô Size

leftA = rectSize.rightX + gapA
topA = rectSize.topY
rightA = leftA + WAction
bottomA = topA - HAction

Set rectAction = layer.CreateRectangle(leftA, topA, rightA, bottomA)
rectAction.Fill.ApplyNoFill
rectAction.Outline.Color.CMYKAssign cC, cM, cY, cK
rectAction.Outline.width = 0.3
rectAction.Outline.Justification = cdrOutlineJustificationInside

' ----- T?o text bên trong rectangle -----
Dim txtAction As Shape
Set txtAction = layer.CreateArtisticText(0, 0, actionText, cdrCenterAlignment, cdrVCenterAnchor, "Arial", 21)
    On Error Resume Next
    txtAction.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
txtAction.Fill.UniformColor.RGBAssign 0, 0, 0
txtAction.Outline.SetNoOutline

On Error Resume Next
txtAction.Text.Story.Bold = False
On Error GoTo ErrHandler

' ----- Can gi?a text -----
Dim twA As Double, thA As Double
twA = txtAction.SizeWidth
thA = txtAction.SizeHeight
txtAction.leftX = leftA + (WAction - twA) / 2
txtAction.topY = topA - (HAction - thA) / 2 - 0.5

' ---------------------------
' ----- N?i dung t? checkbox B?ng Hiflex / H?p Ðèn -----
Dim materialText As String

If cbHiflex.value = True Then
    ' "B?ng Hiflex" dùng ChrW cho "á"
    materialText = "B" & ChrW(&H1EA3) & "ng Hiflex"  ' B?ng Hiflex
ElseIf cbHopDen.value = True Then
    ' "H?p Ðèn" dùng ChrW cho "?"
    materialText = "H" & ChrW(&H1ED9) & "p Ðèn"     ' H?p Ðèn
Else
    MsgBox "? Hãy ch?n 1 lo?i v?t li?u (B?ng Hiflex ho?c H?p Ðèn)!", vbExclamation
    Exit Sub
End If

' ----- T?o rectangle bên ph?i ô Action / Size -----
Dim rectMaterial As Shape
Dim WMat As Double, HMat As Double
Dim leftM As Double, topM As Double, rightM As Double, bottomM As Double
Dim gapM As Double

gapM = 0
WMat = 40
HMat = HSize ' cùng chi?u cao v?i ô Size

leftM = rectAction.rightX + gapM
topM = rectAction.topY
rightM = leftM + WMat
bottomM = topM - HMat

Set rectMaterial = layer.CreateRectangle(leftM, topM, rightM, bottomM)
rectMaterial.Fill.ApplyNoFill
rectMaterial.Outline.Color.CMYKAssign cC, cM, cY, cK
rectMaterial.Outline.width = 0.3
rectMaterial.Outline.Justification = cdrOutlineJustificationInside

' ----- T?o text bên trong rectangle -----
Dim txtMaterial As Shape
Set txtMaterial = layer.CreateArtisticText(0, 0, materialText, cdrCenterAlignment, cdrVCenterAnchor, "Arial", 21)
    On Error Resume Next
    txtMaterial.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
txtMaterial.Fill.UniformColor.RGBAssign 0, 0, 0
txtMaterial.Outline.SetNoOutline

On Error Resume Next
txtMaterial.Text.Story.Bold = False
On Error GoTo ErrHandler

' ----- Can gi?a text -----
Dim twM As Double, thM As Double
twM = txtMaterial.SizeWidth
thM = txtMaterial.SizeHeight
txtMaterial.leftX = leftM + (WMat - twM) / 2
txtMaterial.topY = topM - (HMat - thM) / 2 - 0.5

' ----- N?i dung t? checkbox s? m?t -----
Dim soMatText As String

If cb1mat.value = True Then
    soMatText = "1 " & "M" & ChrW(7863) & "t"
ElseIf cb2mat.value = True Then
    soMatText = "2 " & "M" & ChrW(7863) & "t"
Else
    MsgBox "? Hãy ch?n s? " & "M" & ChrW(7863) & "t (1 ho?c 2)!", vbExclamation
    Exit Sub
End If

' ----- T?o rectangle ô S? M?t -----
Dim rectSoMat As Shape, txtSoMat As Shape
Dim WSM As Double, HSM As Double
Dim leftSM As Double, topSM As Double, rightSM As Double, bottomSM As Double
Dim gapSM As Double

WSM = 26.67
HSM = 13.33
gapSM = 0

leftSM = rectMaterial.rightX + gapSM
topSM = rectMaterial.topY
rightSM = leftSM + WSM
bottomSM = topSM - HSM

Set rectSoMat = layer.CreateRectangle(leftSM, topSM, rightSM, bottomSM)
rectSoMat.Fill.ApplyNoFill
rectSoMat.Outline.Color.CMYKAssign cC, cM, cY, cK
rectSoMat.Outline.width = 0.3
rectSoMat.Outline.Justification = cdrOutlineJustificationInside

' ----- T?o text trong rectangle -----
Set txtSoMat = layer.CreateArtisticText(0, 0, soMatText, cdrCenterAlignment, cdrVCenterAnchor, "Arial", 21)
    On Error Resume Next
    txtSoMat.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
txtSoMat.Fill.UniformColor.RGBAssign 0, 0, 0
txtSoMat.Outline.SetNoOutline

' Canh gi?a text
Dim twSM As Double, thSM As Double
twSM = txtSoMat.SizeWidth
thSM = txtSoMat.SizeHeight
txtSoMat.leftX = leftSM + (WSM - twSM) / 2
txtSoMat.topY = topSM - (HSM - thSM) / 2 - 0.5
' -----
' L?y n?i dung và m?c d?nh n?u tr?ng
Dim txtSoTruValue As String
txtSoTruValue = Trim(Me.sotru.Text)
If txtSoTruValue = "" Then txtSoTruValue = "0"

' Ghép luôn " Tr?" b?ng ChrW(7909)
txtSoTruValue = txtSoTruValue & " " & "Tr" & ChrW(7909)

' ----- T?o rectangle ô s? tr? -----
Dim rectSoTru As Shape, txtSoTru As Shape
Dim WST As Double, HST As Double
Dim leftST As Double, topST As Double, rightST As Double, bottomST As Double
Dim gapST As Double

WST = 26.67
HST = 13.33
gapST = 0  ' kho?ng cách v?i ô bên trái

' V? trí d?a vào rectSoMat (ô S? M?t dã t?o)
leftST = rectSoMat.rightX + gapST
topST = rectSoMat.topY
rightST = leftST + WST
bottomST = topST - HST

' Rectangle ô s? tr?
Set rectSoTru = layer.CreateRectangle(leftST, topST, rightST, bottomST)
rectSoTru.Fill.ApplyNoFill
rectSoTru.Outline.Color.CMYKAssign cC, cM, cY, cK
rectSoTru.Outline.width = 0.3
rectSoTru.Outline.Justification = cdrOutlineJustificationInside

' Text bên trong rectangle
Set txtSoTru = layer.CreateArtisticText(0, 0, txtSoTruValue, cdrCenterAlignment, cdrVCenterAnchor, "Arial", 21)
    On Error Resume Next
    txtSoTru.Text.AlignProperties.Alignment = cdrCenterAlignment
    On Error GoTo ErrHandler
txtSoTru.Fill.UniformColor.RGBAssign 0, 0, 0
txtSoTru.Outline.SetNoOutline

' Canh gi?a text trong rect
Dim twST As Double, thST As Double
twST = txtSoTru.SizeWidth
thST = txtSoTru.SizeHeight
txtSoTru.leftX = leftST + (WST - twST) / 2
txtSoTru.topY = topST - (HST - thST) / 2 - 0.5

' ----------------------------------------------- tu day la phan them
' ----- Reset form sau khi t?o shape -----
cblm.value = False
cbtb.value = False
cbHiflex.value = False
cbHopDen.value = False
cb1mat.value = False
cb2mat.value = False

Me.txtOutlet.Text = ""
Me.txtNote.Text = ""
Me.sotru.Text = ""

' ----- Group t?t c? shape v?a t?o -----
' ----- Group 1: SR + ghi chú -----
Dim grp1 As Shape
Dim srGroup1 As ShapeRange
Set srGroup1 = New ShapeRange

srGroup1.Add rect1
srGroup1.Add txt1
srGroup1.Add rect2
srGroup1.Add txt2
srGroup1.Add rect3
srGroup1.Add txt3
srGroup1.Add rect4
srGroup1.Add txt4
srGroup1.Add rect5
srGroup1.Add txt5
srGroup1.Add rect6
srGroup1.Add txt6

Set grp1 = srGroup1.Group
grp1.name = "GRP_SR_GHICHU"   ' d?t tên n?u mu?n

' ----- Group 2: Outlet + Size + Action + Material + S? m?t + S? tr? -----
Dim grp2 As Shape
Dim srGroup2 As ShapeRange
Set srGroup2 = New ShapeRange

srGroup2.Add rectOutlet
srGroup2.Add txtOutlet
srGroup2.Add rectOutletInput
srGroup2.Add txtOutletInput
srGroup2.Add rectSize
srGroup2.Add txtSize
srGroup2.Add rectAction
srGroup2.Add txtAction
srGroup2.Add rectMaterial
srGroup2.Add txtMaterial
srGroup2.Add rectSoMat
srGroup2.Add txtSoMat
srGroup2.Add rectSoTru
srGroup2.Add txtSoTru

Set grp2 = srGroup2.Group
grp2.name = "GRP_OUTLET_DETAIL"

' ----- Group 3: Gom c? Group 1 và Group 2 -----
Dim grpAll As Shape
Dim srGroupAll As ShapeRange
Set srGroupAll = New ShapeRange

srGroupAll.Add grp1
srGroupAll.Add grp2

Set grpAll = srGroupAll.Group
grpAll.name = "GRP_ALL"

Dim selW As Double
Dim grpW As Double
Dim scaleFactor As Double
Dim anchorX As Double, anchorY As Double
Dim groupAll As Shape
Dim oldRef As Long

' T?o group (gi? code c?a b?n)
Set groupAll = srGroupAll.Group
groupAll.name = "GroupAll"


' Kích thu?c object g?c
selW = selectedShape.SizeWidth
selH = selectedShape.SizeHeight

' Ch? scale n?u object n?m ngang (ngang = cao)
If selW >= selH Then

    ' Kích thu?c group
    grpW = groupAll.SizeWidth

    ' T? l? scale theo ngang
    scaleFactor = selW / grpW

    ' --- Quan tr?ng: dùng ReferencePoint = BottomLeft d? PositionX/PositionY tuong ?ng v?i dáy-trái
    oldRef = ActiveDocument.ReferencePoint
    ActiveDocument.ReferencePoint = cdrBottomLeft

    ' L?y t?a d? anchor theo bottom-left
    anchorX = groupAll.PositionX
    anchorY = groupAll.PositionY

    ' Ðua group v? g?c (bottom-left = 0,0)
    groupAll.SetPosition 0, 0

    ' Scale (SetSize s? dùng reference point hi?n t?i)
    groupAll.SetSize grpW * scaleFactor, groupAll.SizeHeight * scaleFactor

    ' Tr? v? v? trí ban d?u (bottom-left)
    groupAll.SetPosition anchorX, anchorY

    ' Restore reference point ban d?u
    ActiveDocument.ReferencePoint = oldRef

End If


        doc.unit = oldUnit
        
      '  MsgBox "? Ðã t?o 2 shape li?n k? v?i d? li?u t? cbsr", vbInformation
        Exit Sub
    
ErrHandler:
    If Not doc Is Nothing Then doc.unit = oldUnit
 MsgBox "? L?i: " & Err.Description, vbCritical
End Sub

Private Sub cblm_Click()
    If cblm.value = True Then cbtb.value = False
End Sub


Private Sub cbsr_Change()

End Sub

Private Sub cbtb_Click()
    If cbtb.value = True Then cblm.value = False
End Sub

Private Sub cbHiflex_Click()
    If cbHiflex.value = True Then cbHopDen.value = False
End Sub
Private Sub cbHopDen_Click()
    If cbHopDen.value = True Then cbHiflex.value = False
End Sub
Private Sub cb1Mat_Click()
    If cb1mat.value = True Then cb2mat.value = False
End Sub
Private Sub cb2Mat_Click()
    If cb2mat.value = True Then cb1mat.value = False
End Sub

Private Function CheckTemplateReady() As Boolean
    CheckTemplateReady = True
    Dim errMsg As String
    errMsg = ""
    
    ' Kiem tra selection
    If ActiveSelectionRange Is Nothing Or ActiveSelectionRange.shapes.Count = 0 Then
        errMsg = errMsg & "• Chon it nhat 1 object!" & vbCrLf
    End If
    
    ' Kiem tra cbsr
    If Trim(Me.cbsr.Text) = "" Then
        errMsg = errMsg & "• Chon noi dung SR!" & vbCrLf
    End If
    
    ' Kiem tra cbSS
    If Trim(Me.cbss.Text) = "" Then
        errMsg = errMsg & "• Chon noi dung SS!" & vbCrLf
    End If
    
    ' Kiem tra txtOutlet
    If Trim(Me.cbsr.Text) = "" Then
        errMsg = errMsg & "• Nhap ten Outlet!" & vbCrLf
    End If
    
    ' Kiem tra action checkbox
    If Not (cblm.value Or cbtb.value) Then
        errMsg = errMsg & "• Chon han muc Lam moi/Thay bat!" & vbCrLf
    End If
    
    ' Kiem tra vat lieu
    If Not (cbHiflex.value Or cbHopDen.value) Then
        errMsg = errMsg & "• Chon vat lieu Hiflex/Hop Den!" & vbCrLf
    End If
    
    ' Kiem tra so mat
    If Not (cb1mat.value Or cb2mat.value) Then
        errMsg = errMsg & "• Chon so Mat (1 hoac 2)!" & vbCrLf
    End If
    
    ' Neu co loi, bao va tra False
    If errMsg <> "" Then
        MsgBox "Chua du dieu kien de tao template:" & vbCrLf & errMsg, vbExclamation
        CheckTemplateReady = False
    End If
End Function

Private Sub CommandButton1_Click()

End Sub

Private Sub cmdReload_Click()
    On Error GoTo ErrReload
    Dim lastVal As String
    lastVal = LoadLastOutlet()
    If Len(lastVal) > 0 Then
        Me.txtOutlet.Text = lastVal
    Else
        MsgBox "Chua có d? li?u Outlet dã luu.", vbInformation
    End If
    Exit Sub
ErrReload:
    MsgBox "Không th? n?p l?i Outlet: " & Err.Description, vbExclamation
End Sub

Private Sub Label7_Click()

End Sub

Private Sub resetall_Click()
    Dim ctrl As MSForms.Control
    
    For Each ctrl In Me.Controls
        If TypeName(ctrl) = "TextBox" Then
            ctrl.Text = ""
        ElseIf TypeName(ctrl) = "ComboBox" Then
            ctrl.ListIndex = -1
        End If
    Next ctrl
End Sub

Private Sub sotru_Change()

End Sub

Private Sub SR_Click()

End Sub

Private Sub UserForm_Click()

End Sub

' ================== Persist helpers: Save/Load last Outlet ==================
Private Function GetPersistFolder() As String
    Dim p As String
    p = Environ$("APPDATA") & "\KhungTen"
    GetPersistFolder = p
End Function

Private Function GetPersistPath() As String
    GetPersistPath = GetPersistFolder() & "\last_outlet.txt"
End Function

Private Sub EnsureFolderExists(ByVal folderPath As String)
    On Error Resume Next
    Dim fso As Object
    Set fso = CreateObject("Scripting.FileSystemObject")
    If Not fso.FolderExists(folderPath) Then
        fso.CreateFolder folderPath
    End If
End Sub

Private Sub SaveLastOutlet(ByVal value As String)
    On Error Resume Next
    Dim fso As Object, ts As Object
    Dim folderPath As String, filePath As String
    folderPath = GetPersistFolder()
    filePath = GetPersistPath()
    EnsureFolderExists folderPath
    Set fso = CreateObject("Scripting.FileSystemObject")
    Set ts = fso.CreateTextFile(filePath, True, False) ' overwrite, ASCII
    ts.Write value
    ts.Close
End Sub

Private Function LoadLastOutlet() As String
    On Error Resume Next
    Dim fso As Object, ts As Object
    Dim filePath As String
    filePath = GetPersistPath()
    Set fso = CreateObject("Scripting.FileSystemObject")
    If fso.FileExists(filePath) Then
        Set ts = fso.OpenTextFile(filePath, 1, False)
        LoadLastOutlet = ts.ReadAll
        ts.Close
    Else
        LoadLastOutlet = ""
    End If
End Function


